import "server-only";
import { createHash } from "node:crypto";
import savedDrafts from "@/data/saved-drafts.json";
import { appModels } from "./ai";
import { AiLimitError, AiUnavailableError, callModels, noQuota } from "./call-models";
import { checkedFacts } from "./check-case";
import { destinationOf } from "./checklist";
import {
  DraftRejectedError,
  draftInput,
  draftWriter,
  savedDraftsSchema,
  toLetter,
  usableSavedDraft,
} from "./draft";
import { shouldMockAi } from "./env";
import { gapsFrom, renderLetter, writerLabel, type Letter } from "./letter";
import { quotaFor } from "./quota";
import { cancelWriting, getCase, saveDraft, startWriting } from "./store";

export type WriteOutcome =
  | "ok"
  | "not_found"
  | "closed"
  | "not_ready"
  | "expired"
  | "busy"
  | "session_limit"
  | "draft_failed";

/** Writes the draft with AI, checks it with code and saves it. It is never sent from here. */
export async function writeDraft(sessionId: string, caseId: string): Promise<WriteOutcome> {
  shouldMockAi(); // throws on a wrongly set up production server, before anything is claimed
  const claim = await startWriting(sessionId, caseId);
  if (claim.result === "already_written") return "ok";
  if (claim.result !== "ok") return claim.result;

  const started = Date.now();
  try {
    const found = await getCase(sessionId, caseId);
    if (!found?.notice) throw new Error("The case to write about is gone");
    const orderCode = found.notice.orderCode ?? "(nomor tidak terbaca)";
    const input = draftInput(
      found,
      orderCode,
      gapsFrom(found.checks),
      destinationOf(checkedFacts(found)),
    );

    let letter: Letter;
    try {
      const { models, mock } = await appModels();
      const { value, model } = await callModels(
        models,
        mock ? noQuota : quotaFor(sessionId),
        draftWriter(input),
      );
      letter = toLetter(value, input, { by: mock ? "mock" : "live", model });
    } catch (error) {
      const expected =
        error instanceof AiLimitError ||
        error instanceof AiUnavailableError ||
        error instanceof DraftRejectedError;
      if (!expected) throw error;
      const saved = usableSavedDraft(savedDraftsSchema.parse(savedDrafts), found.scenario, input);
      if (!saved) {
        await cancelWriting(sessionId, caseId);
        if (!(error instanceof AiLimitError)) return "draft_failed";
        return error.reason === "no_session" ? "not_found" : "session_limit";
      }
      letter = toLetter(saved.draft, input, { by: "saved", model: saved.model });
    }

    const body = renderLetter(letter, new Map(found.evidence.map((e) => [e.id, e.label])));
    const result = await saveDraft(
      sessionId,
      caseId,
      claim.version,
      { letter, body, hash: createHash("sha256").update(body).digest("hex") },
      {
        tool: "write_draft",
        summary: `${writerLabel(letter.source)}. Kode sudah memeriksa sumber dari ${letter.claims.length} klaim.`,
        reason: "Semua bukti sudah dicek. Sekarang menunggu persetujuanmu.",
        duration_ms: Date.now() - started,
      },
    );
    return result === "stale" ? "closed" : result;
  } catch (error) {
    await cancelWriting(sessionId, caseId).catch(() => {});
    throw error;
  }
}
