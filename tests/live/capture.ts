import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { LanguageModel } from "ai";
import { callModels, noQuota, type NamedModel } from "@/lib/call-models";
import { checkEvidence, destinationOf, rate } from "@/lib/checklist";
import {
  askForChoice,
  CHOICE_PROMPT_VERSION,
  describeSituation,
  savedChoicesSchema,
  situationHash,
} from "@/lib/choose-step";
import {
  DRAFT_PROMPT_VERSION,
  DraftRejectedError,
  draftInput,
  draftWriter,
  savedDraftsSchema,
  usableSavedDraft,
  type AiDraft,
  type SavedDraft,
} from "@/lib/draft";
import { gapsFrom } from "@/lib/letter";
import { allowedSteps } from "@/lib/next-step";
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

/** All images of a case. A photo added later is read live, and its saved reading is only a backup. */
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
    ...sample.evidence.map((evidence): Item => ({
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

/**
 * Saves one real next-step choice for the case as it starts, made from the saved
 * readings. It must be the expected step. Returns what was wrong.
 */
export async function captureChoice(input: {
  model: NamedModel;
  sample: SampleCase;
  expected: string;
  readingsPath: string;
  savePath: string;
  pause: () => Promise<unknown>;
  log: (line: string) => void;
}): Promise<string[]> {
  const { model, sample, log, savePath } = input;
  const readings = savedReadingsSchema.parse(JSON.parse(readFileSync(input.readingsPath, "utf8")));
  const { orderDate, sanctionDate } = sampleCaseDates(sample, new Date());
  const readingOf = (file: string) => {
    const found = readings.find((r) => r.file === file && r.promptVersion === PROMPT_VERSION);
    if (!found) throw new Error(`No saved reading of ${file}`);
    return found;
  };

  const first = readingOf(sample.notice.file);
  if (first.kind !== "notice") throw new Error("The notice was saved as evidence");
  const notice = datedNotice(first.seen, { orderDate, sanctionDate });
  const facts = sample.evidence
    .filter(({ addedLater }) => !addedLater)
    .flatMap(({ file, kind }) => {
      const reading = readingOf(file);
      if (reading.kind !== "facts") throw new Error(`${file} was saved as a notice`);
      return datedFacts(reading.seen, orderDate).map((fact) => ({ ...fact, evidenceId: file, kind }));
    });
  const checks = checkEvidence({ ...notice, facts, answers: [] });
  const options = allowedSteps(checks, []);
  const situation = describeSituation(checks, options, []);
  const key = { situation: situationHash(situation), promptVersion: CHOICE_PROMPT_VERSION };

  const saved = existsSync(savePath)
    ? savedChoicesSchema.parse(JSON.parse(readFileSync(savePath, "utf8")))
    : [];
  const earlier = saved.find(
    (c) => c.situation === key.situation && c.promptVersion === key.promptVersion,
  );
  if (earlier) {
    log(`kept  next step: ${earlier.optionId}, chosen by ${earlier.model} at ${earlier.madeAt}`);
    return [];
  }

  await input.pause();
  const { value } = await callModels([model], noQuota, (m) => askForChoice(m, situation, options));
  log(`next step: ${JSON.stringify(value)}`);
  if (value.optionId !== input.expected) {
    return [`next step: ${value.optionId}, expected ${input.expected}`];
  }
  // A choice made with an older prompt is never used again, so it is replaced.
  const current = saved.filter((c) => c.promptVersion === CHOICE_PROMPT_VERSION);
  current.push({ ...value, ...key, model: model.name, madeAt: new Date().toISOString() });
  writeFileSync(savePath, `${JSON.stringify(current, null, 2)}\n`);
  return [];
}

/**
 * Saves one real draft for Budi's complete case, made from the saved readings of
 * all images. It is saved only when it passes the checks the app uses.
 */
export async function captureDraft(input: {
  model: NamedModel;
  sample: SampleCase;
  readingsPath: string;
  savePath: string;
  pause: () => Promise<unknown>;
  log: (line: string) => void;
}): Promise<string[]> {
  const { model, sample, log, savePath } = input;
  const readings = savedReadingsSchema.parse(JSON.parse(readFileSync(input.readingsPath, "utf8")));
  const { orderDate, sanctionDate } = sampleCaseDates(sample, new Date());
  const readingOf = (file: string) => {
    const found = readings.find((r) => r.file === file && r.promptVersion === PROMPT_VERSION);
    if (!found) throw new Error(`No saved reading of ${file}`);
    return found;
  };
  const first = readingOf(sample.notice.file);
  if (first.kind !== "notice") throw new Error("The notice was saved as evidence");
  const notice = datedNotice(first.seen, { orderDate, sanctionDate });

  const images = sample.evidence.map(({ file, kind, label }) => {
    const reading = readingOf(file);
    if (reading.kind !== "facts") throw new Error(`${file} was saved as a notice`);
    return { file, kind, label, sha256: reading.sha256, facts: datedFacts(reading.seen, orderDate) };
  });
  const facts = images.flatMap(({ file, kind, facts }) =>
    facts.map((fact) => ({ ...fact, evidenceId: file, kind })),
  );
  const checks = checkEvidence({ ...notice, facts, answers: [] });
  const rating = rate(checks);
  if (rating !== "kuat") return [`draft: the case is ${rating}, expected kuat`];

  const draftFor = draftInput(
    {
      rating,
      checks: checks.map(({ item, result, evidenceIds }) => ({ item, result, evidence_ids: evidenceIds })),
      statements: [],
      evidence: images.map(({ file, facts, ...image }) => ({
        ...image,
        id: file,
        read_status: "read" as const,
        facts: facts.map((fact) => ({
          type: fact.type,
          statement: fact.statement,
          occurred_at: fact.occurredAt,
          order_code: fact.orderCode,
          place: fact.place,
          source_text: fact.sourceText,
          confidence: fact.confidence,
        })),
      })),
    },
    sample.orderCode,
    gapsFrom(checks),
    destinationOf(facts),
  );

  const saved = existsSync(savePath)
    ? savedDraftsSchema.parse(JSON.parse(readFileSync(savePath, "utf8")))
    : [];
  const earlier = usableSavedDraft(saved, sample.scenario, draftFor);
  if (earlier) {
    log(`kept  draft, written by ${earlier.model}`);
    return [];
  }

  await input.pause();
  try {
    const codes = draftFor.sources.map(({ code, label }) => `${code} ${label}`).join(", ");
    const report = (draft: AiDraft, problems: string[]) =>
      log(
        [
          "REJECTED draft",
          ...draft.claims.map((c, i) => `  claim ${i + 1}: ${c.text}\n    sources given: ${JSON.stringify(c.sources)}`),
          `  valid sources: ${codes}`,
          ...problems.map((p) => `  problem: ${p}`),
        ].join("\n"),
      );
    const { value } = await callModels([model], noQuota, draftWriter(draftFor, report));
    log(`draft: ${JSON.stringify(value, null, 1)}`);
    const shaOf = (code: string) => draftFor.sources.find((s) => s.code === code)!.sha256!;
    const entry: SavedDraft = {
      scenario: sample.scenario,
      promptVersion: DRAFT_PROMPT_VERSION,
      model: model.name,
      writtenAt: new Date().toISOString(),
      opening: value.opening,
      claims: value.claims.map(({ text, sources }) => ({
        text,
        evidence: sources.map(shaOf),
      })),
      request: value.request,
    };
    const current = saved.filter((d) => d.promptVersion === DRAFT_PROMPT_VERSION);
    writeFileSync(savePath, `${JSON.stringify([...current, entry], null, 2)}\n`);
    return [];
  } catch (error) {
    if (error instanceof DraftRejectedError) return error.problems.map((p) => `draft: ${p}`);
    throw error;
  }
}
