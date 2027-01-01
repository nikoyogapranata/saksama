import "server-only";
import { caseView, type CaseView } from "./case-view";
import { writerLabel, type Part } from "./letter";
import type { Reply } from "./reply";
import type { StoredAppeal, StoredCase } from "./store";
import { wibLongDate, wibTime } from "./wib";

// What the Periksa and Status pages show.

export type PartView = {
  text: string;
  own: boolean;
  evidenceIds: string[];
  /** Answers the driver gave before, when the text rests on them. */
  statements: string[];
};
export type AppealView = {
  caseId: string;
  stage: CaseView["stage"];
  /** Everything is checked and nothing is being asked, so a letter can be written. */
  canWrite: boolean;
  writing: boolean;
  deadline: string;
  rating: CaseView["rating"];
  evidence: CaseView["evidence"];
  letter: {
    draftId: string;
    hash: string;
    kind: "appeal" | "explanation";
    opening: PartView;
    claims: PartView[];
    gaps: string[];
    request: PartView;
    writtenBy: string;
    edited: boolean;
  } | null;
  submission: {
    sentAt: string;
    text: string;
    stage: "sent" | "reviewing" | "answered";
    reply: Reply | null;
  } | null;
};

export function appealView(found: StoredCase, { draft, submission }: StoredAppeal): AppealView {
  const view = caseView(found);
  const part = ({ text, own, evidenceIds, statementIds }: Part): PartView => ({
    text,
    own,
    evidenceIds,
    statements: own
      ? []
      : found.statements.filter(({ id }) => statementIds.includes(id)).map(({ answer }) => answer),
  });
  return {
    caseId: found.id,
    stage: view.stage,
    canWrite: found.state === "memeriksa" && found.checked && found.open_question === null,
    writing: found.state === "menulis",
    deadline: `${wibLongDate(found.deadline_at)}, ${wibTime(found.deadline_at)} WIB`,
    rating: view.rating,
    evidence: view.evidence,
    letter: draft && {
      draftId: draft.id,
      hash: draft.hash,
      kind: draft.content.kind,
      opening: part(draft.content.opening),
      claims: draft.content.claims.map(part),
      gaps: draft.content.gaps,
      request: part(draft.content.request),
      writtenBy: writerLabel(draft.content.source),
      edited: draft.created_by === "driver",
    },
    submission: submission && {
      sentAt: `${wibLongDate(submission.sent_at)}, ${wibTime(submission.sent_at)} WIB`,
      text: submission.sent_text,
      stage: submission.stage,
      reply: submission.reply,
    },
  };
}
