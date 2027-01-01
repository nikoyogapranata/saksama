import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { reopenCase } from "@/lib/store";

/** "Kembali ke kasus": discards the draft and its approval, so evidence can be added. */
export async function POST(_request: Request, { params }: RouteContext<"/api/cases/[id]/reopen">) {
  return guarded("POST /api/cases/[id]/reopen", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const result = await reopenCase(visitor.sessionId, visitor.caseId);
    return result === "ok" ? appealResponse(visitor.sessionId, visitor.caseId) : problem(result);
  });
}
