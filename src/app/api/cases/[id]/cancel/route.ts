import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { cancelCase } from "@/lib/store";

/** "Batalkan": ends the case. Nothing is sent. */
export async function POST(_request: Request, { params }: RouteContext<"/api/cases/[id]/cancel">) {
  return guarded("POST /api/cases/[id]/cancel", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const result = await cancelCase(visitor.sessionId, visitor.caseId);
    return result === "ok" ? appealResponse(visitor.sessionId, visitor.caseId) : problem(result);
  });
}
