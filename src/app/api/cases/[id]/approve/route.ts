import { z } from "zod";
import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { approveDraft } from "@/lib/store";

const bodySchema = z.strictObject({ draftId: z.uuid(), hash: z.hash("sha256") });

/** The driver approves the exact text on his screen, named by its hash. */
export async function POST(request: Request, { params }: RouteContext<"/api/cases/[id]/approve">) {
  return guarded("POST /api/cases/[id]/approve", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");
    const { sessionId, caseId } = visitor;
    const result = await approveDraft(sessionId, caseId, body.data.draftId, body.data.hash);
    return result === "ok" ? appealResponse(sessionId, caseId) : problem(result);
  });
}
