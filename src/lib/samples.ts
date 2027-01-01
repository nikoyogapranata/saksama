import "server-only";
import { extname } from "node:path";
import budi from "../../evidence/budi/case.json";
import images from "@/data/sample-images.json";
import { sampleCaseSchema, type SampleCase } from "./sample-case";

/** Sample cases a visitor can start. More are added in phase 4. */
export const scenarios = ["budi"] as const;
export type Scenario = (typeof scenarios)[number];

const cases: Record<Scenario, SampleCase> = { budi: sampleCaseSchema.parse(budi) };
const hashes: Record<Scenario, Record<string, string>> = images;

export type NewEvidence = { kind: string; label: string; storage_path: string; sha256: string };

export const sampleCase = (scenario: Scenario) => cases[scenario];
export const sampleHash = (scenario: Scenario, file: string) => hashes[scenario][file];

/** The images a new case starts with. They point to the shared files. */
export function startingEvidence(scenario: Scenario): NewEvidence[] {
  const sample = cases[scenario];
  return [
    { file: sample.notice.file, kind: "notice", label: "Surat sanksi" },
    ...sample.evidence.filter(({ addedLater }) => !addedLater),
  ].map(({ file, kind, label }) => {
    const sha256 = sampleHash(scenario, file);
    return { kind, label, sha256, storage_path: `samples/${sha256}${extname(file)}` };
  });
}
