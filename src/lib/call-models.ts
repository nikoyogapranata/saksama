import "server-only";
import { APICallError, type LanguageModel } from "ai";
import { z } from "zod";

export type NamedModel = { name: string; model: LanguageModel };

/** The answer to "may I make one more AI call with this model?" */
export type Reservation = "ok" | "no_session" | "session_limit" | "reread_limit" | "daily_limit";

/** Counts calls. Tests and scripts that have no session use `noQuota`. */
export type Quota = {
  reserve(model: string): Promise<Reservation>;
  /** Google says this model has no calls left today. */
  usedUp(model: string): Promise<void>;
};
export const noQuota: Quota = { reserve: async () => "ok", usedUp: async () => {} };

/** This session may not make the call, so another model would not help. */
export class AiLimitError extends Error {
  constructor(readonly reason: "no_session" | "session_limit" | "reread_limit") {
    super(`AI call refused (${reason})`);
    this.name = "AiLimitError";
  }
}

/**
 * No model gave an answer. The original errors are not attached, because they
 * can hold evidence contents and would then end up in the logs.
 */
export class AiUnavailableError extends Error {
  constructor(readonly reasons: string[]) {
    super(`AI gave no answer (${reasons.join(", ")})`);
    this.name = "AiUnavailableError";
  }
}

/** Thrown by `ask` to stop at once, without another attempt or model. */
export class FinalError extends Error {
  constructor(readonly reason: Error) {
    super(reason.message);
    this.name = "FinalError";
  }
}

const quotaErrorSchema = z.object({
  error: z.object({
    details: z.array(
      z.object({ violations: z.array(z.object({ quotaId: z.string().optional() })).optional() }),
    ),
  }),
});

/** "daily" and "minute" are both 429. Only the daily one lasts until tomorrow. */
function rateLimit(error: unknown): "daily" | "minute" | null {
  if (!APICallError.isInstance(error) || error.statusCode !== 429) return null;
  try {
    const body = quotaErrorSchema.parse(JSON.parse(error.responseBody ?? ""));
    const violations = body.error.details.flatMap((detail) => detail.violations ?? []);
    return violations.some(({ quotaId }) => quotaId?.includes("PerDay")) ? "daily" : "minute";
  } catch {
    return "minute";
  }
}

function reasonFor(error: unknown): string {
  if (APICallError.isInstance(error)) return `HTTP ${error.statusCode ?? "error"}`;
  return error instanceof Error ? error.name : "unknown";
}

/**
 * Tries the first model twice and each later model once. A rate limit is never
 * retried: it goes straight to the next model. Every attempt is counted first.
 */
export async function callModels<T>(
  models: NamedModel[],
  quota: Quota,
  ask: (model: LanguageModel) => Promise<T>,
): Promise<{ value: T; model: string }> {
  const reasons: string[] = [];
  for (const [index, { name, model }] of models.entries()) {
    for (let attempt = index === 0 ? 2 : 1; attempt > 0; attempt--) {
      const reservation = await quota.reserve(name);
      if (reservation === "daily_limit") {
        reasons.push(`${name}: daily limit`);
        break;
      }
      if (reservation !== "ok") throw new AiLimitError(reservation);
      try {
        return { value: await ask(model), model: name };
      } catch (error) {
        if (error instanceof FinalError) throw error.reason;
        const limit = rateLimit(error);
        reasons.push(`${name}: ${limit ? `HTTP 429 ${limit} limit` : reasonFor(error)}`);
        if (limit === "daily") await quota.usedUp(name);
        if (limit) break;
      }
    }
  }
  throw new AiUnavailableError(reasons);
}
