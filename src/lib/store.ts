import "server-only";
import { z } from "zod";
import { db } from "./db";
import { checkIds, checkResults, type Check } from "./checklist";
import { letterSchema, type Letter } from "./letter";
import { questionKinds } from "./next-step";
import { replySchema, type Reply } from "./reply";
import {
  caseStates,
  factTypes,
  noticeSchema,
  ratings,
  type Fact,
  type Notice,
  type Rating,
} from "./schemas";
import type { NewEvidence } from "./samples";
import type { Reservation } from "./call-models";

// The only file that talks to the database. Every function on a case takes the
// visitor's session, and the SQL functions check it (0003_cases.sql).

async function rpc<T>(name: string, args: Record<string, unknown>, schema: z.ZodType<T>) {
  const { data, error } = await db().rpc(name, args);
  // The message can quote evidence contents, so only the code may reach the logs.
  if (error) throw new Error(`Database function ${name} failed (${error.code})`);
  return schema.parse(data);
}

const time = z.iso.datetime({ offset: true });
export const readSources = ["live", "saved", "saved_after_failure", "mock"] as const;
export type ReadSource = (typeof readSources)[number];

const questionSchema = z.object({
  item: z.enum(checkIds),
  kind: z.enum(questionKinds),
  /** How many images were read when it was asked. */
  evidence_count: z.number(),
});
export const answerChoices = ["none", "text", "yes", "no"] as const;

const caseSchema = z.object({
  id: z.uuid(),
  scenario: z.string(),
  state: z.enum(caseStates),
  notice: noticeSchema.nullable(),
  order_date: z.iso.date(),
  sanctioned_at: time,
  deadline_at: time,
  version: z.number(),
  rule_code: z.string().nullable(),
  rating: z.enum(ratings).nullable(),
  /** False when something changed since the last check. */
  checked: z.boolean(),
  asked_items: z.array(z.string()),
  open_question: questionSchema.nullable(),
  checks: z.array(
    z.object({
      item: z.enum(checkIds),
      result: z.enum(checkResults),
      reason: z.string(),
      evidence_ids: z.array(z.uuid()),
    }),
  ),
  statements: z.array(
    z.object({
      id: z.uuid(),
      item: z.string(),
      question: z.string(),
      choice: z.enum(answerChoices),
      answer: z.string(),
    }),
  ),
  evidence: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      label: z.string(),
      sha256: z.string(),
      read_status: z.enum(["unread", "read", "failed"]),
      read_source: z.enum(readSources).nullable(),
      read_model: z.string().nullable(),
      read_at: time.nullable(),
      facts: z.array(
        z.object({
          id: z.uuid(),
          type: z.enum(factTypes),
          statement: z.string(),
          occurred_at: time.nullable(),
          order_code: z.string().nullable(),
          place: z.string().nullable(),
          source_text: z.string().nullable(),
          confidence: z.enum(["high", "medium", "low"]),
        }),
      ),
    }),
  ),
  steps: z.array(
    z.object({
      step_no: z.number(),
      tool: z.string(),
      summary: z.string(),
      reason: z.string(),
      status: z.enum(["running", "done", "waiting", "failed"]),
      duration_ms: z.number().nullable(),
      created_at: time,
      decided_by: z.enum(["ai", "saved", "rule", "mock"]).nullable(),
      decided_model: z.string().nullable(),
    }),
  ),
});
export type StoredCase = z.infer<typeof caseSchema>;
export type Step = { tool: string; summary: string; reason: string; duration_ms: number };
export type CheckStep = Step & {
  status: "done" | "waiting";
  decided_by?: "ai" | "saved" | "rule" | "mock";
  decided_model?: string | null;
};

export const createSession = (tokenHash: string) =>
  rpc("create_session", { p_token_hash: tokenHash }, z.uuid());

export const findSession = (tokenHash: string) =>
  rpc("find_session", { p_token_hash: tokenHash }, z.uuid().nullable());

export const createCase = (
  sessionId: string,
  input: {
    scenario: string;
    orderDate: string;
    sanctionedAt: Date;
    deadlineAt: Date;
    evidence: NewEvidence[];
  },
) =>
  rpc(
    "create_case",
    {
      p_session_id: sessionId,
      p_scenario: input.scenario,
      p_order_date: input.orderDate,
      p_sanctioned_at: input.sanctionedAt.toISOString(),
      p_deadline_at: input.deadlineAt.toISOString(),
      p_evidence: input.evidence,
    },
    z.uuid(),
  );

/** Null when the case does not exist or belongs to another session. */
export const getCase = (sessionId: string, caseId: string) =>
  rpc("get_case", { p_session_id: sessionId, p_case_id: caseId }, caseSchema.nullable());

export const addEvidence = (
  sessionId: string,
  caseId: string,
  evidence: NewEvidence & { id: string },
) =>
  rpc(
    "add_evidence",
    {
      p_session_id: sessionId,
      p_case_id: caseId,
      p_evidence_id: evidence.id,
      p_kind: evidence.kind,
      p_label: evidence.label,
      p_storage_path: evidence.storage_path,
      p_sha256: evidence.sha256,
    },
    z.enum(["ok", "not_found", "closed", "too_many", "duplicate"]),
  );

export const startReading = (
  sessionId: string,
  caseId: string,
  evidenceId: string,
  reread: boolean,
) =>
  rpc(
    "start_reading",
    {
      p_session_id: sessionId,
      p_case_id: caseId,
      p_evidence_id: evidenceId,
      p_reread: reread,
    },
    z.discriminatedUnion("result", [
      z.object({ result: z.enum(["not_found", "closed", "already_read", "busy"]) }),
      z.object({
        result: z.literal("ok"),
        kind: z.string(),
        label: z.string(),
        storage_path: z.string(),
        sha256: z.string(),
        order_date: z.iso.date(),
        sanctioned_at: time,
      }),
    ]),
  );

export const saveReading = (
  sessionId: string,
  caseId: string,
  evidenceId: string,
  reading: {
    source: ReadSource;
    model: string;
    promptVersion: string;
    readAt: string;
    notice: Notice | null;
    facts: Fact[];
    step: Step;
  },
) =>
  rpc(
    "save_reading",
    {
      p_session_id: sessionId,
      p_case_id: caseId,
      p_evidence_id: evidenceId,
      p_source: reading.source,
      p_model: reading.model,
      p_prompt_version: reading.promptVersion,
      p_read_at: reading.readAt,
      p_notice: reading.notice,
      p_facts: reading.facts.map((fact) => ({
        type: fact.type,
        statement: fact.statement,
        occurred_at: fact.occurredAt,
        order_code: fact.orderCode,
        place: fact.place,
        source_text: fact.sourceText,
        confidence: fact.confidence,
      })),
      p_step: reading.step,
    },
    z.enum(["ok", "not_found", "closed"]),
  );

export const failReading = (sessionId: string, caseId: string, evidenceId: string, step: Step) =>
  rpc(
    "fail_reading",
    { p_session_id: sessionId, p_case_id: caseId, p_evidence_id: evidenceId, p_step: step },
    z.enum(["ok", "not_found"]),
  );

/** The storage path, or null when the image does not belong to this session. */
export const getEvidenceFile = (sessionId: string, caseId: string, evidenceId: string) =>
  rpc(
    "get_evidence_file",
    { p_session_id: sessionId, p_case_id: caseId, p_evidence_id: evidenceId },
    z.string().nullable(),
  );

export const startCheck = (sessionId: string, caseId: string) =>
  rpc(
    "start_check",
    { p_session_id: sessionId, p_case_id: caseId },
    z.discriminatedUnion("result", [
      z.object({ result: z.enum(["not_found", "closed", "not_ready", "already_checked", "busy"]) }),
      z.object({ result: z.literal("ok"), version: z.number() }),
    ]),
  );

export const cancelCheck = (sessionId: string, caseId: string) =>
  rpc("cancel_check", { p_session_id: sessionId, p_case_id: caseId }, z.unknown());

export const saveCheck = (
  sessionId: string,
  caseId: string,
  input: {
    version: number;
    ruleCode: string;
    rating: Rating;
    checks: Check[];
    question: z.infer<typeof questionSchema> | null;
    steps: CheckStep[];
  },
) =>
  rpc(
    "save_check",
    {
      p_session_id: sessionId,
      p_case_id: caseId,
      p_version: input.version,
      p_rule_code: input.ruleCode,
      p_rating: input.rating,
      p_checks: input.checks.map(({ evidenceIds, ...check }) => ({
        ...check,
        evidence_ids: evidenceIds,
      })),
      p_question: input.question,
      p_steps: input.steps,
    },
    z.enum(["ok", "not_found", "closed", "stale"]),
  );

export const answerQuestion = (
  sessionId: string,
  caseId: string,
  input: {
    item: string;
    question: string;
    choice: (typeof answerChoices)[number];
    answer: string;
    step: Step;
  },
) =>
  rpc(
    "answer_question",
    {
      p_session_id: sessionId,
      p_case_id: caseId,
      p_item: input.item,
      p_question: input.question,
      p_choice: input.choice,
      p_answer: input.answer,
      p_step: input.step,
    },
    z.enum(["ok", "not_found", "closed", "no_question"]),
  );

// Writing, approving and sending ------------------------------------------

export const stages = ["sent", "reviewing", "answered"] as const;
const appealSchema = z.object({
  draft: z
    .object({
      id: z.uuid(),
      version: z.number(),
      content: letterSchema,
      body: z.string(),
      hash: z.string(),
      created_by: z.enum(["agent", "driver"]),
    })
    .nullable(),
  submission: z
    .object({
      sent_at: time,
      sent_text: z.string(),
      rating: z.enum(ratings),
      stage: z.enum(stages),
      reply: replySchema.nullable(),
      replied_at: time.nullable(),
    })
    .nullable(),
});
export type StoredAppeal = z.infer<typeof appealSchema>;

const own = (sessionId: string, caseId: string) => ({ p_session_id: sessionId, p_case_id: caseId });

/** Null when the case does not exist or belongs to another session. */
export const getAppeal = (sessionId: string, caseId: string) =>
  rpc("get_appeal", own(sessionId, caseId), appealSchema.nullable());

export const startWriting = (sessionId: string, caseId: string) =>
  rpc(
    "start_writing",
    own(sessionId, caseId),
    z.discriminatedUnion("result", [
      z.object({
        result: z.enum(["not_found", "closed", "not_ready", "expired", "already_written", "busy"]),
      }),
      z.object({ result: z.literal("ok"), version: z.number() }),
    ]),
  );

export const cancelWriting = (sessionId: string, caseId: string) =>
  rpc("cancel_writing", own(sessionId, caseId), z.unknown());

type Text = { letter: Letter; body: string; hash: string };
const textArgs = ({ letter, body, hash }: Text) => ({
  p_content: letter,
  p_body: body,
  p_hash: hash,
});

export const saveDraft = (
  sessionId: string,
  caseId: string,
  version: number,
  text: Text,
  step: Step & Pick<CheckStep, "decided_by" | "decided_model">,
) =>
  rpc(
    "save_draft",
    { ...own(sessionId, caseId), p_version: version, ...textArgs(text), p_step: step },
    z.enum(["ok", "not_found", "stale"]),
  );

export const editDraft = (
  sessionId: string,
  caseId: string,
  draftId: string,
  text: Text,
  statements: { id: string; text: string }[],
  step: Step,
) =>
  rpc(
    "edit_draft",
    {
      ...own(sessionId, caseId),
      p_draft_id: draftId,
      ...textArgs(text),
      p_statements: statements,
      p_step: step,
    },
    z.enum(["ok", "not_found", "closed", "stale"]),
  );

export const reopenCase = (sessionId: string, caseId: string) =>
  rpc("reopen_case", own(sessionId, caseId), z.enum(["ok", "not_found", "closed"]));

export const cancelCase = (sessionId: string, caseId: string) =>
  rpc("cancel_case", own(sessionId, caseId), z.enum(["ok", "not_found", "already_sent"]));

export const approveDraft = (sessionId: string, caseId: string, draftId: string, hash: string) =>
  rpc(
    "approve_draft",
    { ...own(sessionId, caseId), p_draft_id: draftId, p_hash: hash },
    z.enum(["ok", "not_found", "closed", "changed", "expired"]),
  );

/** Only the send route may import this. A unit test checks it. */
export const sendAppeal = (sessionId: string, caseId: string, hash: string, step: Step) =>
  rpc(
    "send_appeal",
    { ...own(sessionId, caseId), p_hash: hash, p_step: step },
    z.enum(["ok", "not_found", "closed", "not_approved", "changed", "expired"]),
  );

export const advanceSimulation = (
  sessionId: string,
  caseId: string,
  from: (typeof stages)[number],
  reply: Reply | null,
) =>
  rpc(
    "advance_simulation",
    { ...own(sessionId, caseId), p_from: from, p_reply: reply },
    z.enum(["ok", "not_found", "not_sent"]),
  );

export const reserveAiCall = (input: {
  sessionId: string;
  model: string;
  reread: boolean;
  sessionLimit: number;
  rereadLimit: number;
  dailyLimit: number;
}): Promise<Reservation> =>
  rpc(
    "reserve_ai_call",
    {
      p_session_id: input.sessionId,
      p_model: input.model,
      p_is_reread: input.reread,
      p_session_limit: input.sessionLimit,
      p_reread_limit: input.rereadLimit,
      p_daily_limit: input.dailyLimit,
    },
    z.enum(["ok", "no_session", "session_limit", "reread_limit", "daily_limit"]),
  );

export const markModelUsedUp = (model: string, dailyLimit: number) =>
  rpc("mark_model_used_up", { p_model: model, p_daily_limit: dailyLimit }, z.unknown());
