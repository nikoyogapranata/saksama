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

const shared = (scenario: Scenario, image: { file: string; kind: string; label: string }) => {
  const sha256 = sampleHash(scenario, image.file);
  return {
    kind: image.kind,
    label: image.label,
    sha256,
    storage_path: `samples/${sha256}${extname(image.file)}`,
  };
};

/** The images a new case starts with. They point to the shared files. */
export function startingEvidence(scenario: Scenario): NewEvidence[] {
  const sample = cases[scenario];
  return [
    { file: sample.notice.file, kind: "notice", label: "Surat sanksi" },
    ...sample.evidence.filter(({ addedLater }) => !addedLater),
  ].map((image) => shared(scenario, image));
}

/** Only these use a saved reading first. Anything added later is read live. */
export const isStartingImage = (sha256: string) =>
  scenarios.some((scenario) => startingEvidence(scenario).some((e) => e.sha256 === sha256));

/** "Pakai foto contoh": the photo that is added later. It points to the shared file too. */
export function laterSample(scenario: string): NewEvidence | null {
  const known = scenarios.find((id) => id === scenario);
  const image = known && cases[known].evidence.find(({ addedLater }) => addedLater);
  return known && image ? shared(known, image) : null;
}

export function hasLaterSample(scenario: string, usedHashes: string[]): boolean {
  const sample = laterSample(scenario);
  return sample !== null && !usedHashes.includes(sample.sha256);
}
