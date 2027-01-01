import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";

/** The letter and its status as they are now. */
export async function GET(_request: Request, { params }: RouteContext<"/api/cases/[id]/appeal">) {
  return guarded("GET /api/cases/[id]/appeal", async () => {
    const visitor = await visitorCase(params);
    return visitor ? appealResponse(visitor.sessionId, visitor.caseId) : problem("not_found");
  });
}
