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
 * AI_MODE=live is for production and for one deliberate check by hand. A
 * production server never uses the mock model: without "live" it throws.
 */
export function shouldMockAi(): boolean {
  const live = process.env.AI_MODE === "live";
  if (process.env.NODE_ENV === "production" && !live) {
    throw new Error('AI_MODE must be "live" in production');
  }
  return !live;
}

export function aiStatus(): "configured" | "not configured" | "AI_MODE must be live" {
  if (process.env.NODE_ENV === "production" && process.env.AI_MODE !== "live") {
    return "AI_MODE must be live";
  }
  return aiSchema.safeParse(process.env).success ? "configured" : "not configured";
}
