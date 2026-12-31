import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, it } from "vitest";
import { model } from "@/lib/ai";
import { readEvidence, readNotice } from "@/lib/read-evidence";
import { sampleCaseDates, sampleCaseSchema } from "@/lib/sample-case";
import { compareFacts, compareNotice } from "./compare";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const folder = new URL("../../evidence/budi/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, folder));
const sample = sampleCaseSchema.parse(JSON.parse(read("case.json").toString("utf8")));
const dates = sampleCaseDates(sample, new Date());
const pauseMs = Number(process.env.LIVE_PAUSE_MS ?? 7_000);

let calls = 0;

/** Reads all images one by one. A rate limit error stops the whole run. */
async function readAll(round: string) {
  const problems: string[] = [];
  const report = (file: string, found: unknown, issues: string[]) => {
    console.log(`[${round}] ${issues.length ? "FAIL" : "ok"} ${file}\n${JSON.stringify(found, null, 1)}`);
    problems.push(...issues.map((issue) => `${file}: ${issue}`));
  };
  const pause = () => (calls++ > 0 ? sleep(pauseMs) : undefined);

  await pause();
  const notice = await readNotice({ model: model(), bytes: read(sample.notice.file), ...dates });
  report(sample.notice.file, notice, compareNotice(notice, sample, dates));

  for (const evidence of sample.evidence) {
    await pause();
    const facts = await readEvidence({
      model: model(),
      bytes: read(evidence.file),
      orderDate: dates.orderDate,
    });
    report(evidence.file, facts, compareFacts(facts, evidence, sample, dates.orderDate));
  }
  expect(problems).toEqual([]);
}

// `bail: 1` skips the three rounds when the first pass fails.
it("reads all images once", () => readAll("first pass"));
it.each([1, 2, 3])("reads all images again, round %i", (round) => readAll(`round ${round}`));
