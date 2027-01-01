import { caseResponse, guarded, problem, visitorCase } from "@/lib/api";
import { checkCase } from "@/lib/check-case";

// Up to three AI attempts of 30 seconds each.
export const maxDuration = 120;

/** Compares the evidence, rates the case and chooses the next step. */
export async function POST(_request: Request, { params }: RouteContext<"/api/cases/[id]/check">) {
  return guarded("POST /api/cases/[id]/check", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const result = await checkCase(visitor.sessionId, visitor.caseId);
    return result === "ok" ? caseResponse(visitor.sessionId, visitor.caseId) : problem(result);
  });
}
