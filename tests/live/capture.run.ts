import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { fallbackModel } from "@/lib/ai";
import { sampleCaseSchema } from "@/lib/sample-case";
import { captureReadings } from "./capture";

// npm run capture: makes the saved readings of Budi's first images with the fallback model.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const folder = new URL("../../evidence/budi/", import.meta.url);
const readImage = (file: string) => readFileSync(new URL(file, folder));

it("captures the built-in images", async () => {
  const model = fallbackModel();
  console.log(`model: ${model.name}`);
  const problems = await captureReadings({
    model,
    sample: sampleCaseSchema.parse(JSON.parse(readImage("case.json").toString("utf8"))),
    readImage,
    savePath: fileURLToPath(new URL("../../src/data/saved-readings.json", import.meta.url)),
    pause: () => sleep(Number(process.env.LIVE_PAUSE_MS ?? 7_000)),
    log: console.log,
  });
  expect(problems).toEqual([]);
});
