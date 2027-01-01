import "server-only";
import type { Quota } from "./call-models";
import { aiEnv } from "./env";
import { SESSION_AI_CALL_LIMIT, SESSION_REREAD_LIMIT } from "./limits";
import { markModelUsedUp, reserveAiCall } from "./store";

/** Counts every AI call of this session, and of each model for the day. */
export function quotaFor(sessionId: string, reread = false): Quota {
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
