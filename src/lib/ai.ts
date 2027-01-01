import "server-only";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import type { NamedModel } from "./call-models";
import { aiEnv, shouldMockAi } from "./env";

function gemini(name: string): LanguageModel {
  return createGoogle({ apiKey: aiEnv().GOOGLE_GENERATIVE_AI_API_KEY })(name);
}

/** The main model, without the fallback. Used by the live test. */
export function mainModel(): NamedModel {
  const name = aiEnv().AI_MODEL;
  return { name, model: gemini(name) };
}

export function fallbackModel(): NamedModel {
  const name = aiEnv().AI_FALLBACK_MODEL;
  return { name, model: gemini(name) };
}

/** The models to try, in order. Names come from the environment. */
export async function appModels(): Promise<{ models: NamedModel[]; mock: boolean }> {
  if (shouldMockAi()) {
    const { mockModel } = await import("./mock-model");
    return { models: [{ name: "mock", model: mockModel() }], mock: true };
  }
  return { models: [mainModel(), fallbackModel()], mock: false };
}
