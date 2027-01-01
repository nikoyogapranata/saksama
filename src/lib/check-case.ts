import "server-only";
import savedChoices from "@/data/saved-choices.json";
import { appModels } from "./ai";
import { noQuota } from "./call-models";
import { checkEvidence, itemIds, rate, type CheckedFact } from "./checklist";
import { chooseStep, savedChoicesSchema } from "./choose-step";
import { shouldMockAi } from "./env";
import { allowedSteps, questionText, type NextStep } from "./next-step";
import { quotaFor } from "./quota";
import type { Rating } from "./schemas";
import { cancelCheck, getCase, saveCheck, startCheck, type CheckStep, type StoredCase } from "./store";
import { wibLongDate } from "./wib";

export const ratingNames: Record<Rating, string> = {
  kuat: "Kuat",
  belum_jelas: "Belum jelas",
  lemah: "Lemah",
};

export function checkedFacts(found: Pick<StoredCase, "evidence">): CheckedFact[] {
  return found.evidence
    .filter(({ read_status }) => read_status === "read")
    .flatMap(({ id, kind, facts }) =>
      facts.map((fact) => ({
        evidenceId: id,
        kind,
        type: fact.type,
        statement: fact.statement,
        occurredAt: fact.occurred_at,
        orderCode: fact.order_code,
        place: fact.place,
        sourceText: fact.source_text,
        confidence: fact.confidence,
      })),
    );
}

export type CheckOutcome = "ok" | "not_found" | "closed" | "busy" | "not_ready" | "unsupported";

/** Compares the evidence, rates the case and chooses the next step. Saves it all together. */
export async function checkCase(sessionId: string, caseId: string): Promise<CheckOutcome> {
  shouldMockAi(); // throws on a wrongly set up production server, before anything is claimed
  const claim = await startCheck(sessionId, caseId);
  if (claim.result === "already_checked") return "ok";
  if (claim.result !== "ok") return claim.result;

  try {
    const found = await getCase(sessionId, caseId);
    if (!found?.notice) throw new Error("The case to check is gone");
    const { notice } = found;
    if (notice.accusationType !== "makanan_tidak_diterima") {
      await cancelCheck(sessionId, caseId);
      return "unsupported";
    }

    const started = Date.now();
    const checks = checkEvidence({
      orderCode: notice.orderCode,
      reportedAt: notice.reportedAt,
      facts: checkedFacts(found),
      answers: found.statements,
    });
    const rating = rate(checks);
    const met = itemIds.filter((id) => checks.some((c) => c.item === id && c.result === "met"));
    const steps: CheckStep[] = [];
    if (!found.rule_code) {
      steps.push({
        tool: "find_rule",
        summary: `Aturan ON-05 dan ON-04 dipakai. Batas banding: ${wibLongDate(found.deadline_at)}.`,
        reason: "Tuduhannya: makanan tidak diterima pelanggan.",
        status: "done",
        duration_ms: 0,
      });
    }
    steps.push({
      tool: "compare_evidence",
      summary: `${met.length} dari ${itemIds.length} hal sudah terbukti. Penilaian: ${ratingNames[rating]}.`,
      reason: "Bukti baru dibaca atau ada jawaban baru, jadi kasus dicek ulang.",
      status: "done",
      duration_ms: Date.now() - started,
    });
    if (!found.rule_code) steps.at(-1)!.reason = "Semua gambar sudah dibaca.";

    const evidenceCount = found.evidence.filter((e) => e.read_status === "read").length;
    const open = found.open_question;
    // After a reread, a question that still matters stays open without a new choice.
    const stillOpen =
      open !== null &&
      open.evidence_count === evidenceCount &&
      allowedSteps(checks, found.asked_items.filter((item) => item !== open.item)).some(
        (step) => "item" in step && step.item === open.item && step.kind === open.kind,
      );

    let question = stillOpen ? open : null;
    if (!stillOpen) {
      const choosing = Date.now();
      const decision = await chooseStep({
        checks,
        asked: found.asked_items,
        options: allowedSteps(checks, found.asked_items),
        models: async () => {
          const app = await appModels();
          return { ...app, quota: app.mock ? noQuota : quotaFor(sessionId) };
        },
        saved: savedChoicesSchema.parse(savedChoices),
      });
      steps.push({
        ...describe(decision.step, rating),
        reason: decision.reason,
        duration_ms: Date.now() - choosing,
        decided_by: decision.decidedBy,
        decided_model: decision.model,
      });
      if ("item" in decision.step) {
        const { item, kind } = decision.step;
        question = { item, kind, evidence_count: evidenceCount };
      }
    }

    const saved = await saveCheck(sessionId, caseId, {
      version: claim.version,
      ruleCode: "ON-05",
      rating,
      checks,
      question,
      steps,
    });
    // Stale: new evidence arrived meanwhile. The page sees that and checks again.
    return saved === "stale" ? "ok" : saved;
  } catch (error) {
    await cancelCheck(sessionId, caseId).catch(() => {});
    throw error;
  }
}

function describe(step: NextStep, rating: Rating): Pick<CheckStep, "tool" | "summary" | "status"> {
  if ("item" in step) {
    return {
      tool: "ask_driver",
      summary: `Bertanya ke kamu: ${questionText(step.item, step.kind)}`,
      status: "waiting",
    };
  }
  return {
    tool: "continue",
    summary:
      rating === "kuat"
        ? "Bukti lengkap. Siap lanjut ke penulisan banding."
        : "Lanjut dengan bukti yang ada. Kekurangannya akan ditulis apa adanya.",
    status: "done",
  };
}
