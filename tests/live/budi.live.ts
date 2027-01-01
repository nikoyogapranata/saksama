import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { model } from "@/lib/ai";
import { aiEnv } from "@/lib/env";
import { readEvidence, readNotice } from "@/lib/read-evidence";
import { sampleCaseDates, sampleCaseSchema } from "@/lib/sample-case";
import { compareFacts, compareNotice } from "./compare";
import { openProgress, passKey } from "./progress";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const folder = new URL("../../evidence/budi/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, folder));
const sample = sampleCaseSchema.parse(JSON.parse(read("case.json").toString("utf8")));
const dates = sampleCaseDates(sample, new Date());
const pauseMs = Number(process.env.LIVE_PAUSE_MS ?? 7_000);
const modelName = aiEnv().AI_MODEL;

const progress = openProgress(fileURLToPath(new URL("../../.live/budi.json", import.meta.url)));
// A saved answer is valid only for the same model, image, prompts, checks and expected answers.
const sources = [
  "../../src/lib/ai.ts",
  "../../src/lib/image.ts",
  "../../src/lib/read-evidence.ts",
  "../../src/lib/sample-case.ts",
  "../../src/lib/schemas.ts",
  "../../src/lib/wib.ts",
  "./compare.ts",
  "../../evidence/budi/case.json",
].map((path) => readFileSync(new URL(path, import.meta.url)));
const firstPassKey = (file: string) => passKey(modelName, file, read(file), ...sources);
// The round is part of the key, so a round never uses an answer from another one.
const roundKey = (round: number, file: string) => passKey(firstPassKey(file), `round ${round}`);

let calls = 0;

/** Reads all images one by one. A provider error stops the whole run. */
async function readAll(
  round: string,
  { keyFor, keepWrong }: { keyFor: (file: string) => string; keepWrong: boolean },
) {
  console.log(`[${round}] model: ${modelName}`);
  const problems: string[] = [];

  async function check<T>(file: string, ask: () => Promise<T>, compare: (found: T) => string[]) {
    const saved = progress.find(keyFor(file));
    if (saved) {
      const result = saved.issues.length ? "FAIL" : "ok";
      console.log(`[${round}] ${result} ${file}: answered earlier, at ${saved.savedAt ?? saved.passedAt}`);
      problems.push(...saved.issues.map((issue) => `${file}: ${issue}`));
      return;
    }
    if (calls++ > 0) await sleep(pauseMs);
    const found = await ask();
    const issues = compare(found);
    console.log(`[${round}] ${issues.length ? "FAIL" : "ok"} ${file}\n${JSON.stringify(found, null, 1)}`);
    problems.push(...issues.map((issue) => `${file}: ${issue}`));
    if (issues.length === 0 || keepWrong) {
      progress.save(keyFor(file), { file, model: modelName, issues, found });
    }
  }

  await check(
    sample.notice.file,
    () => readNotice({ model: model(), bytes: read(sample.notice.file), ...dates }),
    (notice) => compareNotice(notice, sample, dates),
  );
  for (const evidence of sample.evidence) {
    await check(
      evidence.file,
      () => readEvidence({ model: model(), bytes: read(evidence.file), orderDate: dates.orderDate }),
      (facts) => compareFacts(facts, evidence, sample, dates.orderDate),
    );
  }
  expect(problems).toEqual([]);
}

// Every part continues where its last run stopped. `bail: 1` skips the rest
// after a failure. The rounds also keep wrong answers: asking again until the
// answer is right would hide mistakes.
it("reads all images once", () =>
  readAll("first pass", { keyFor: firstPassKey, keepWrong: false }));
it.each([1, 2, 3])("reads all images again, round %i", (round) =>
  readAll(`round ${round}`, { keyFor: (file) => roundKey(round, file), keepWrong: true }),
);
