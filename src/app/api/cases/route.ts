import { z } from "zod";
import { caseResponse, guarded, problem } from "@/lib/api";
import { appealDeadline } from "@/lib/deadline";
import { sampleCaseDates } from "@/lib/sample-case";
import { sampleCase, scenarios, startingEvidence } from "@/lib/samples";
import { currentOrNewSession } from "@/lib/session";
import { createCase } from "@/lib/store";

const bodySchema = z.strictObject({ scenario: z.enum(scenarios) });

/** Starts a sample case. Its images point to the shared files, so nothing is uploaded. */
export async function POST(request: Request) {
  return guarded("POST /api/cases", async () => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");
    const { scenario } = body.data;

    const sessionId = await currentOrNewSession();
    const { orderDate, sanctionedAt } = sampleCaseDates(sampleCase(scenario), new Date());
    const caseId = await createCase(sessionId, {
      scenario,
      orderDate,
      sanctionedAt,
      deadlineAt: appealDeadline(sanctionedAt),
      evidence: startingEvidence(scenario),
    });
    return caseResponse(sessionId, caseId, 201);
  });
}
