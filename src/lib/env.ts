import "server-only";
import { z } from "zod";

// Each group is read only when it is needed, so the app still builds
// and the home page still opens before every key is filled in.

const databaseSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
});

const aiSchema = z.object({
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1),
  AI_MODEL: z.string().min(1),
  AI_FALLBACK_MODEL: z.string().min(1),
  /** For each model. */
  DAILY_AI_CALL_LIMIT: z.coerce.number().int().positive(),
});

export function databaseEnv() {
  return databaseSchema.parse(process.env);
}

export function aiEnv() {
  return aiSchema.parse(process.env);
}

/**
 * Development and tests use the mock model, so they never spend the free quota.
 * AI_MODE overrides this, for example for one deliberate check by hand.
 */
export function shouldMockAi() {
  const mode = z.enum(["live", "mock"]).optional().parse(process.env.AI_MODE || undefined);
  return mode ? mode === "mock" : process.env.NODE_ENV !== "production";
}

export function isAiConfigured() {
  return aiSchema.safeParse(process.env).success;
}
