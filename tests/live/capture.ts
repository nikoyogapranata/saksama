import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { LanguageModel } from "ai";
import { callModels, noQuota, type NamedModel } from "@/lib/call-models";
import {
  datedFacts,
  datedNotice,
  PROMPT_VERSION,
  seeFacts,
  seeNotice,
  type SeenFacts,
  type SeenNotice,
} from "@/lib/read-evidence";
import { sampleCaseDates, type SampleCase } from "@/lib/sample-case";
import { findReading, savedReadingsSchema } from "@/lib/saved-readings";
import { compareFacts, compareNotice } from "./compare";

type Answer = ({ kind: "notice"; seen: SeenNotice } | { kind: "facts"; seen: SeenFacts }) & {
  issues: string[];
};
type Item = { file: string; read: (model: LanguageModel, bytes: Uint8Array) => Promise<Answer> };

/** The images a case starts with. A photo added later is always read live. */
function itemsOf(sample: SampleCase): Item[] {
  const dates = sampleCaseDates(sample, new Date());
  return [
    {
      file: sample.notice.file,
      read: async (model, bytes) => {
        const seen = await seeNotice(model, bytes);
        return { kind: "notice", seen, issues: compareNotice(datedNotice(seen, dates), sample, dates) };
      },
    },
    ...sample.evidence
      .filter(({ addedLater }) => !addedLater)
      .map((evidence): Item => ({
        file: evidence.file,
        read: async (model, bytes) => {
          const seen = await seeFacts(model, bytes);
          const facts = datedFacts(seen, dates.orderDate);
          return { kind: "facts", seen, issues: compareFacts(facts, evidence, sample, dates.orderDate) };
        },
      })),
  ];
}

/**
 * Reads every image that has no saved reading yet, and saves each correct
 * answer at once, unchanged. An answer that does not match case.json is
 * reported and not saved. Returns what was wrong.
 */
export async function captureReadings(input: {
  model: NamedModel;
  sample: SampleCase;
  readImage: (file: string) => Uint8Array;
  savePath: string;
  pause: () => Promise<unknown>;
  log: (line: string) => void;
}): Promise<string[]> {
  const { model, log, savePath } = input;
  const saved = existsSync(savePath)
    ? savedReadingsSchema.parse(JSON.parse(readFileSync(savePath, "utf8")))
    : [];
  const problems: string[] = [];
  let calls = 0;

  for (const { file, read } of itemsOf(input.sample)) {
    const bytes = input.readImage(file);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const earlier = findReading(saved, sha256, PROMPT_VERSION);
    if (earlier) {
      log(`kept  ${file}: read by ${earlier.model} at ${earlier.readAt}`);
      continue;
    }

    if (calls++ > 0) await input.pause();
    const { value } = await callModels([model], noQuota, (m) => read(m, bytes));
    const { issues, ...answer } = value;
    log(`${issues.length ? "WRONG" : "saved"} ${file}\n${JSON.stringify(answer.seen, null, 1)}`);
    if (issues.length > 0) {
      problems.push(...issues.map((issue) => `${file}: ${issue}`));
      continue;
    }
    saved.push({
      file,
      sha256,
      promptVersion: PROMPT_VERSION,
      model: model.name,
      readAt: new Date().toISOString(),
      ...answer,
    });
    writeFileSync(savePath, `${JSON.stringify(saved, null, 2)}\n`);
  }
  return problems;
}
