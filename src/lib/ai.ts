import "server-only";
import { createGoogle } from "@ai-sdk/google";
import { aiEnv } from "./env";

/** The model name comes from AI_MODEL, so it can change without a code edit. */
export function model() {
  const env = aiEnv();
  const google = createGoogle({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
  return google(env.AI_MODEL);
}
