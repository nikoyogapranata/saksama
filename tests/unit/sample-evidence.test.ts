import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkImage } from "@/lib/image";
import { sampleCaseSchema } from "@/lib/sample-case";
import { sampleHash } from "@/lib/samples";
import type { Fact } from "@/lib/schemas";
import { atWib } from "@/lib/wib";
import { compareFacts } from "../live/compare";

const folder = new URL("../../evidence/budi/", import.meta.url);
const sample = sampleCaseSchema.parse(
  JSON.parse(readFileSync(new URL("case.json", folder), "utf8")),
);

describe("Budi's evidence files", () => {
  it.each([sample.notice.file, ...sample.evidence.map(({ file }) => file)])(
    "%s is a usable image",
    (file) => {
      expect(() => checkImage(readFileSync(new URL(file, folder)))).not.toThrow();
    },
  );

  // If this fails after an image was replaced, run `npm run samples`.
  it.each([sample.notice.file, ...sample.evidence.map(({ file }) => file)])(
    "%s matches the list used by the app",
    (file) => {
      const hash = createHash("sha256").update(readFileSync(new URL(file, folder))).digest("hex");
      expect(hash).toBe(sampleHash("budi", file));
    },
  );
});

describe("comparison used by the live test", () => {
  const date = "2027-01-02";
  const photo = sample.evidence.find(({ file }) => file.startsWith("05"))!;
  const good: Fact = {
    type: "handover",
    statement: "Makanan ada di meja satpam.",
    occurredAt: atWib(date, "12.36"),
    orderCode: null,
    place: null,
    sourceText: "12.36",
    confidence: "high",
  };
  const problems = (...facts: Fact[]) => compareFacts(facts, photo, sample, date);

  it("accepts a correct reading", () => expect(problems(good)).toEqual([]));

  it.each<[string, Partial<Fact>]>([
    ["wrong time", { occurredAt: atWib(date, "12.35") }],
    ["wrong date", { occurredAt: atWib("2027-01-03", "12.36") }],
    ["missing time", { occurredAt: null }],
    ["invented place", { place: "Gedung Lain" }],
    ["building named in the statement", { statement: `Makanan di ${sample.destination}.` }],
    ["low confidence", { confidence: "low" }],
    ["wrong type", { type: "place" }],
  ])("catches: %s", (_, change) => {
    expect(problems({ ...good, ...change })).not.toEqual([]);
  });

  it("catches an unexpected confession", () => {
    expect(problems(good, { ...good, type: "admission" })).toContain("admission: unexpected fact");
  });
});
