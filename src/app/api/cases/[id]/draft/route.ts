import { createHash, randomUUID } from "node:crypto";
import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { applyEdit, editSchema, renderLetter } from "@/lib/letter";
import { editDraft, getAppeal, getCase } from "@/lib/store";
import { writeDraft } from "@/lib/write-draft";

// Up to three AI attempts of 60 seconds each.
export const maxDuration = 200;

/** Writes the draft with AI. */
export async function POST(_request: Request, { params }: RouteContext<"/api/cases/[id]/draft">) {
  return guarded("POST /api/cases/[id]/draft", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const result = await writeDraft(visitor.sessionId, visitor.caseId);
    return result === "ok" ? appealResponse(visitor.sessionId, visitor.caseId) : problem(result);
  });
}

/** "Ubah": saves the driver's changes and cancels any earlier approval. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/cases/[id]/draft">) {
  return guarded("PATCH /api/cases/[id]/draft", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const { sessionId, caseId } = visitor;
    const [found, appeal] = await Promise.all([
      getCase(sessionId, caseId),
      getAppeal(sessionId, caseId),
    ]);
    if (!found || !appeal) return problem("not_found");
    const body = editSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");
    if (!appeal.draft) return problem("closed");
    if (appeal.draft.id !== body.data.draftId) return problem("changed");

    const edited = applyEdit(appeal.draft.content, body.data, randomUUID);
    if (!edited) return problem("bad_request");
    if (edited.changed) {
      const text = renderLetter(edited.letter, new Map(found.evidence.map((e) => [e.id, e.label])));
      const result = await editDraft(
        sessionId,
        caseId,
        appeal.draft.id,
        { letter: edited.letter, body: text, hash: createHash("sha256").update(text).digest("hex") },
        edited.statements,
        {
          tool: "edit_draft",
          summary: "Kamu mengubah isi surat. Persetujuan sebelumnya, jika ada, dibatalkan.",
          reason: "Teks yang kamu ubah dicatat sebagai pernyataanmu, bukan sebagai bukti.",
          duration_ms: 0,
        },
      );
      if (result !== "ok") return problem(result === "stale" ? "changed" : result);
    }
    return appealResponse(sessionId, caseId);
  });
}
