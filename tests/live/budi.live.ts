import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { LanguageModel } from "ai";
import { expect, it } from "vitest";
import { mainModel } from "@/lib/ai";
import { callModels, noQuota } from "@/lib/call-models";
import {
  datedFacts,
  datedNotice,
  promptFingerprint,
  seeFacts,
  seeNotice,
} from "@/lib/read-evidence";
import { sampleCaseDates, sampleCaseSchema } from "@/lib/sample-case";
import { compareFacts, compareNotice } from "./compare";
import { openProgress, passKey } from "./progress";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const folder = new URL("../../evidence/budi/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, folder));
const sample = sampleCaseSchema.parse(JSON.parse(read("case.json").toString("utf8")));
const dates = sampleCaseDates(sample, new Date());
const pauseMs = Number(process.env.LIVE_PAUSE_MS ?? 7_000);
// Only the main model: a round with answers from two models would prove little.
const model = mainModel();

const progress = openProgress(fileURLToPath(new URL("../../.live/budi.json", import.meta.url)));
// A saved answer is valid only for the same model, image, prompts, checks and expected answers.
// The round is part of the key, so a round never uses an answer from another one.
const sources = ["./compare.ts", "../../evidence/budi/case.json"].map((path) =>
  readFileSync(new URL(path, import.meta.url)),
);
const keyFor = (round: number, file: string) =>
  passKey(model.name, file, read(file), promptFingerprint(), ...sources, `round ${round}`);

let calls = 0;

/** Reads all images one by one. A provider error stops the whole run. */
async function readAll(round: number) {
  console.log(`[round ${round}] model: ${model.name}`);
  const problems: string[] = [];

  async function check<T>(
    file: string,
    see: (model: LanguageModel, bytes: Uint8Array) => Promise<T>,
    compare: (seen: T) => string[],
  ) {
    const key = keyFor(round, file);
    let answer = progress.find(key);
    const earlier = answer?.savedAt;
    if (!answer) {
      if (calls++ > 0) await sleep(pauseMs);
      const { value } = await callModels([model], noQuota, (m) => see(m, read(file)));
      // Wrong answers are saved too: asking again until it is right would hide mistakes.
      answer = { file, model: model.name, issues: compare(value), found: value };
      progress.save(key, { ...answer, found: value });
    }
    const { issues, found } = answer;
    console.log(
      `[round ${round}] ${issues.length ? "FAIL" : "ok"} ${file}` +
        (earlier ? `: answered earlier, at ${earlier}` : `\n${JSON.stringify(found, null, 1)}`),
    );
    problems.push(...issues.map((issue) => `${file}: ${issue}`));
  }

  await check(sample.notice.file, seeNotice, (seen) =>
    compareNotice(datedNotice(seen, dates), sample, dates),
  );
  for (const evidence of sample.evidence) {
    await check(evidence.file, seeFacts, (seen) =>
      compareFacts(datedFacts(seen, dates.orderDate), evidence, sample, dates.orderDate),
    );
  }
  expect(problems).toEqual([]);
}

// Every round continues where its last run stopped. `bail: 1` skips the rest after a failure.
it.each([1, 2, 3])("reads all images, round %i", (round) => readAll(round));
