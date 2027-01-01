import { z } from "zod";
import { caseResponse, guarded, problem, visitorCase } from "@/lib/api";
import { readCaseImage } from "@/lib/read-case";

// Up to three AI attempts of 60 seconds each.
export const maxDuration = 200;

const bodySchema = z.strictObject({
  evidenceId: z.uuid(),
  /** "Baca ulang dengan AI": always live, never a saved reading. */
  reread: z.boolean().default(false),
});

/** Reads one image. Each result is saved at once, so a refresh loses nothing. */
export async function POST(request: Request, { params }: RouteContext<"/api/cases/[id]/read">) {
  return guarded("POST /api/cases/[id]/read", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");

    const { sessionId, caseId } = visitor;
    const { evidenceId, reread } = body.data;
    const result = await readCaseImage(sessionId, caseId, evidenceId, reread);
    return result === "ok" ? caseResponse(sessionId, caseId) : problem(result);
  });
}
