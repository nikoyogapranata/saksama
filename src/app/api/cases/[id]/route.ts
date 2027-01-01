import { caseResponse, guarded, problem, visitorCase } from "@/lib/api";

export async function GET(_request: Request, { params }: RouteContext<"/api/cases/[id]">) {
  return guarded("GET /api/cases/[id]", async () => {
    const visitor = await visitorCase(params);
    return visitor ? caseResponse(visitor.sessionId, visitor.caseId) : problem("not_found");
  });
}
