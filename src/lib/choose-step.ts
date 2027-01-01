import "server-only";
import { createHash } from "node:crypto";
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import {
  AiLimitError,
  AiUnavailableError,
  callModels,
  type NamedModel,
  type Quota,
} from "./call-models";
import type { Check, CheckId } from "./checklist";
import { MAX_QUESTIONS, questionText, type NextStep } from "./next-step";

/** Saved choices are matched by this. It is separate from the version for reading images. */
export const CHOICE_PROMPT_VERSION = "2";

export const itemNames: Record<CheckId, string> = {
  R1: "Makanan diambil",
  R2: "Sampai di tujuan",
  R3: "Mencoba menghubungi pelanggan",
  R4: "Makanan diserahkan atau dititipkan",
  R5: "Tempat penitipan adalah gedung tujuan",
  R6: "Pelanggan diberi tahu",
  V1: "Tulisan yang mirip pengakuan",
};

const PROMPT = `You help a delivery driver prepare the only appeal he may send. Code has already checked his evidence. You choose what happens next.
Pick exactly one of the given options. You cannot do anything else.

- Ask for the item that matters most for showing that the food reached the right place.
- Choose "continue" only when no question would help.

Fields:
- optionId: the id of the option, copied exactly.
- reason: one short, plain sentence in Indonesian that tells the driver ("kamu") why this is the next step. Do not use item codes. For food left with security, write "dititipkan", and for the place, "tempat penitipan". Never write "ditarik" or "penarikan". Never say or suggest that the appeal will succeed or that the account will be restored.`;

const choiceSchema = z.object({ optionId: z.string(), reason: z.string().min(5).max(240) });
export type Choice = z.infer<typeof choiceSchema>;

export function choicePromptFingerprint(): string {
  return createHash("sha256")
    .update(JSON.stringify([PROMPT, z.toJSONSchema(choiceSchema)]))
    .digest("hex");
}

/** All the AI sees. Every word comes from our code, never from the evidence. */
export function describeSituation(checks: Check[], options: NextStep[], asked: string[]): string {
  return JSON.stringify({
    checks: checks.map(({ item, result, reason }) => ({ item: itemNames[item], result, reason })),
    options: options.map((step) => ({
      id: step.id,
      meaning: "item" in step ? questionText(step.item, step.kind) : "Lanjut tanpa bertanya.",
    })),
    questionsLeft: MAX_QUESTIONS - asked.length,
  });
}

const PROMISE =
  /jamin|peluang|pasti (diterima|menang|berhasil|pulih|lolos|aktif)|akun\w* (akan|bisa|pasti|segera) |(akan|pasti) dipulihkan/i;

/** One AI call. Throws when the answer is not an allowed option or makes a promise. */
export async function askForChoice(
  model: LanguageModel,
  situation: string,
  options: NextStep[],
): Promise<Choice> {
  const { output } = await generateText({
    model,
    instructions: PROMPT,
    prompt: situation,
    output: Output.object({ schema: choiceSchema }),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(30_000),
  });
  if (!options.some(({ id }) => id === output.optionId)) throw new Error("Option not allowed");
  if (PROMISE.test(output.reason)) throw new Error("Reason makes a promise");
  return output;
}

/** Written only by `npm run capture`, from a real AI run. Never edit one by hand. */
export const savedChoicesSchema = z.array(
  choiceSchema.extend({
    /** SHA-256 of the situation the AI was shown. */
    situation: z.string(),
    promptVersion: z.string(),
    model: z.string(),
    madeAt: z.iso.datetime(),
  }),
);
export type SavedChoice = z.infer<typeof savedChoicesSchema>[number];
export const situationHash = (situation: string) =>
  createHash("sha256").update(situation).digest("hex");

export type DecidedBy = "ai" | "saved" | "rule" | "mock";
export type Decision = {
  step: NextStep;
  reason: string;
  decidedBy: DecidedBy;
  model: string | null;
};

/**
 * AI picks one of the allowed steps. When it cannot, a saved choice from a real
 * run for exactly this situation is used, and otherwise the safest option.
 */
export async function chooseStep(input: {
  checks: Check[];
  asked: string[];
  /** The safest option comes first. */
  options: NextStep[];
  models: () => Promise<{ models: NamedModel[]; mock: boolean; quota: Quota }>;
  saved: SavedChoice[];
}): Promise<Decision> {
  const { options } = input;
  const byRule = (reason: string): Decision => ({
    step: options[0],
    reason,
    decidedBy: "rule",
    model: null,
  });
  if (options.length === 1) {
    return byRule(
      options[0].id === "continue"
        ? "Tidak ada lagi yang perlu ditanyakan."
        : "Hal ini harus jelas dulu sebelum lanjut.",
    );
  }

  const situation = describeSituation(input.checks, options, input.asked);
  const stepOf = (id: string) => options.find((option) => option.id === id);
  try {
    const { models, mock, quota } = await input.models();
    const { value, model } = await callModels(models, quota, (m) =>
      askForChoice(m, situation, options),
    );
    return {
      step: stepOf(value.optionId)!,
      reason: value.reason,
      decidedBy: mock ? "mock" : "ai",
      model,
    };
  } catch (error) {
    if (!(error instanceof AiLimitError || error instanceof AiUnavailableError)) throw error;
    const saved = input.saved.find(
      (choice) =>
        choice.situation === situationHash(situation) &&
        choice.promptVersion === CHOICE_PROMPT_VERSION,
    );
    const step = saved && stepOf(saved.optionId);
    return step
      ? { step, reason: saved.reason, decidedBy: "saved", model: saved.model }
      : byRule("AI sedang tidak bisa memilih, jadi aplikasi memakai pilihan paling aman.");
  }
}
