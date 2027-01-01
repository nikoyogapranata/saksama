import { buildingInPhoto } from "@/lib/checklist";
import type { ExpectedFact, SampleCase } from "@/lib/sample-case";
import type { Fact, Notice } from "@/lib/schemas";
import { atWib } from "@/lib/wib";

const same = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && a.toLowerCase().includes(b.toLowerCase()));
const sameMoment = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : Date.parse(a) === Date.parse(b);

function problemsWith(fact: Fact, expected: ExpectedFact, orderDate: string): string[] {
  const problems: string[] = [];
  if (expected.time !== undefined) {
    const time = expected.time && atWib(orderDate, expected.time);
    if (!sameMoment(fact.occurredAt, time)) problems.push(`time ${fact.occurredAt}, expected ${time}`);
  }
  if (expected.orderCode !== undefined && fact.orderCode !== expected.orderCode) {
    problems.push(`order ${fact.orderCode}, expected ${expected.orderCode}`);
  }
  if (expected.place !== undefined && !same(fact.place, expected.place)) {
    problems.push(`place ${fact.place}, expected ${expected.place}`);
  }
  if (
    expected.mentions &&
    !expected.mentions.some((word) => new RegExp(`\\b${word}\\b`, "i").test(fact.statement))
  ) {
    problems.push(`statement does not mention ${expected.mentions.join(" / ")}`);
  }
  if (fact.confidence === "low") problems.push("low confidence, so it counts as unverified");
  return problems;
}

/** Returns every difference between what was read and what the case says. */
export function compareFacts(
  facts: Fact[],
  evidence: SampleCase["evidence"][number],
  sample: SampleCase,
  orderDate: string,
): string[] {
  const problems: string[] = [];
  const allowed = new Set<string>([
    "other",
    ...evidence.alsoAllowed,
    ...evidence.expect.map(({ type }) => type),
  ]);

  for (const expected of evidence.expect) {
    const candidates = facts.filter(({ type }) => type === expected.type);
    if (candidates.length === 0) {
      problems.push(`${expected.type}: missing`);
      continue;
    }
    if (expected.type !== "other" && candidates.length > 1) {
      problems.push(`${expected.type}: ${candidates.length} facts, expected 1`);
    }
    const results = candidates.map((fact) => problemsWith(fact, expected, orderDate));
    if (!results.some((result) => result.length === 0)) {
      problems.push(...results[0].map((problem) => `${expected.type}: ${problem}`));
    }
  }

  // A fact nobody expected could wrongly prove or break a case in phase 2.
  for (const { type } of facts) {
    if (!allowed.has(type)) problems.push(`${type}: unexpected fact`);
  }
  // The building may appear only where the image really shows it.
  if (!evidence.expect.some(({ place }) => place && same(place, sample.destination))) {
    const building = sample.destination.toLowerCase();
    if (JSON.stringify(facts).toLowerCase().includes(building)) {
      problems.push("names the building, but the image does not show it");
    }
  }
  if (evidence.provesPlace) {
    const photo = facts.map((fact) => ({ ...fact, evidenceId: evidence.file, kind: evidence.kind }));
    const [result] = buildingInPhoto(photo, sample.destination) ?? ["missing"];
    if (result !== "met") problems.push(`does not prove the place (R5 is ${result})`);
  }
  return problems;
}

export function compareNotice(
  notice: Notice,
  sample: SampleCase,
  dates: { orderDate: string; sanctionedAt: Date },
): string[] {
  const problems: string[] = [];
  const reportedAt = atWib(dates.orderDate, sample.notice.reportTime);
  if (notice.orderCode !== sample.orderCode) problems.push(`order ${notice.orderCode}`);
  if (notice.accusationType !== sample.notice.accusationType) {
    problems.push(`accusation ${notice.accusationType}`);
  }
  if (!sameMoment(notice.reportedAt, reportedAt)) {
    problems.push(`report time ${notice.reportedAt}, expected ${reportedAt}`);
  }
  if (!sameMoment(notice.sanctionedAt, dates.sanctionedAt.toISOString())) {
    problems.push(`sanction time ${notice.sanctionedAt}, expected ${dates.sanctionedAt.toISOString()}`);
  }
  return problems;
}
