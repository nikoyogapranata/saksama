import "server-only";
import { appModels } from "./ai";
import { AiLimitError, AiUnavailableError, callModels, noQuota, type Quota } from "./call-models";
import { aiEnv, shouldMockAi } from "./env";
import { downloadFile, isSharedSample } from "./files";
import { SESSION_AI_CALL_LIMIT, SESSION_REREAD_LIMIT } from "./limits";
import {
  datedFacts,
  datedNotice,
  PROMPT_VERSION,
  seeFacts,
  seeNotice,
  type SeenFacts,
  type SeenNotice,
} from "./read-evidence";
import { findReading, savedReadings, type SavedReading } from "./saved-readings";
import {
  failReading,
  markModelUsedUp,
  reserveAiCall,
  saveReading,
  startReading,
  type ReadSource,
} from "./store";
import { wibDate } from "./wib";

export type ReadResult =
  | "ok"
  | "not_found"
  | "closed"
  | "busy"
  | "session_limit"
  | "reread_limit"
  | "ai_unavailable";

type Seen = { kind: "notice"; seen: SeenNotice } | { kind: "facts"; seen: SeenFacts };
type Reading = Seen & { source: ReadSource; model: string; readAt: string };

/** Shown next to a reading that the AI did not make just now. */
export function sourceLabel(source: ReadSource | null): string | null {
  switch (source) {
    case "saved":
      return "Dibaca AI sebelumnya";
    case "saved_after_failure":
      return "Hasil tersimpan";
    case "mock":
      return "Data tiruan, bukan AI";
    default:
      return null;
  }
}

function quotaFor(sessionId: string, reread: boolean): Quota {
  const dailyLimit = aiEnv().DAILY_AI_CALL_LIMIT;
  return {
    reserve: (model) =>
      reserveAiCall({
        sessionId,
        model,
        reread,
        sessionLimit: SESSION_AI_CALL_LIMIT,
        rereadLimit: SESSION_REREAD_LIMIT,
        dailyLimit,
      }),
    usedUp: async (model) => void (await markModelUsedUp(model, dailyLimit)),
  };
}

async function readLive(
  sessionId: string,
  image: { kind: string; storage_path: string },
  reread: boolean,
): Promise<Reading> {
  const bytes = await downloadFile(image.storage_path);
  const { models, mock } = await appModels();
  const { value, model } = await callModels<Seen>(
    models,
    mock ? noQuota : quotaFor(sessionId, reread),
    async (languageModel) =>
      image.kind === "notice"
        ? { kind: "notice", seen: await seeNotice(languageModel, bytes) }
        : { kind: "facts", seen: await seeFacts(languageModel, bytes) },
  );
  return { ...value, model, source: mock ? "mock" : "live", readAt: new Date().toISOString() };
}

/** Reads one image of a case and saves the facts and the agent step together. */
export async function readCaseImage(
  sessionId: string,
  caseId: string,
  evidenceId: string,
  reread: boolean,
): Promise<ReadResult> {
  shouldMockAi(); // throws on a wrongly set up production server, before anything is claimed
  const image = await startReading(sessionId, caseId, evidenceId, reread);
  if (image.result === "already_read") return "ok";
  if (image.result !== "ok") return image.result;

  const started = Date.now();
  const step = (summary: string) => ({
    tool: image.kind === "notice" ? "read_notice" : "read_evidence",
    summary: `${image.label}: ${summary}`,
    reason: reread ? "Kamu meminta gambar ini dibaca ulang." : "Gambar ini belum dibaca.",
    duration_ms: Date.now() - started,
  });
  const giveUp = (summary: string) => failReading(sessionId, caseId, evidenceId, step(summary));

  try {
    const saved = findReading(savedReadings(), image.sha256, PROMPT_VERSION);
    const fromSaved = (found: SavedReading, source: ReadSource): Reading => ({ ...found, source });

    let reading: Reading;
    if (saved && !reread && isSharedSample(image.storage_path)) {
      reading = fromSaved(saved, "saved");
    } else {
      try {
        reading = await readLive(sessionId, image, reread);
      } catch (error) {
        const expected = error instanceof AiLimitError || error instanceof AiUnavailableError;
        if (!expected) throw error;
        // On a reread the earlier reading stays, and the driver is told it failed.
        if (!saved || reread) {
          await giveUp(
            error instanceof AiLimitError ? "batas pemakaian AI tercapai." : "AI belum bisa membaca.",
          );
          if (error instanceof AiUnavailableError) return "ai_unavailable";
          return error.reason === "no_session" ? "not_found" : error.reason;
        }
        reading = fromSaved(saved, "saved_after_failure");
      }
    }

    const dates = {
      orderDate: image.order_date,
      sanctionDate: wibDate(new Date(image.sanctioned_at)),
    };
    const notice = reading.kind === "notice" ? datedNotice(reading.seen, dates) : null;
    const facts = reading.kind === "facts" ? datedFacts(reading.seen, dates.orderDate) : [];
    const found = notice ? "surat sanksi terbaca." : `${facts.length} fakta ditemukan.`;
    const label = sourceLabel(reading.source);
    return await saveReading(sessionId, caseId, evidenceId, {
      source: reading.source,
      model: reading.model,
      promptVersion: PROMPT_VERSION,
      readAt: reading.readAt,
      notice,
      facts,
      step: step(label ? `${found} ${label} (${reading.model}).` : found),
    });
  } catch (error) {
    // Free the image, so the driver can try again.
    await giveUp("gagal dibaca.").catch(() => {});
    throw error;
  }
}
