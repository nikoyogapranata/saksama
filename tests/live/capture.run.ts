import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { fallbackModel } from "@/lib/ai";
import { sampleCaseSchema } from "@/lib/sample-case";
import { captureChoice, captureDraft, captureReadings } from "./capture";

// npm run capture: makes Budi's saved results with the fallback model.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const folder = new URL("../../evidence/budi/", import.meta.url);
const readImage = (file: string) => readFileSync(new URL(file, folder));

const data = (file: string) => fileURLToPath(new URL(`../../src/data/${file}`, import.meta.url));

it("captures the sample images, the first next step and one draft", async () => {
  const model = fallbackModel();
  console.log(`model: ${model.name}`);
  const shared = {
    model,
    sample: sampleCaseSchema.parse(JSON.parse(readImage("case.json").toString("utf8"))),
    pause: () => sleep(Number(process.env.LIVE_PAUSE_MS ?? 7_000)),
    log: console.log,
  };
  const readingsPath = data("saved-readings.json");
  expect(await captureReadings({ ...shared, readImage, savePath: readingsPath })).toEqual([]);
  expect(
    await captureChoice({
      ...shared,
      readingsPath,
      savePath: data("saved-choices.json"),
      expected: "ask:R5",
    }),
  ).toEqual([]);
  expect(
    await captureDraft({ ...shared, readingsPath, savePath: data("saved-drafts.json") }),
  ).toEqual([]);
});
