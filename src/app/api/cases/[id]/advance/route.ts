import { z } from "zod";
import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { simulatedReply } from "@/lib/reply";
import { advanceSimulation, getAppeal, getCase, stages } from "@/lib/store";

/** The stage on the screen, so a double tap moves only one step. */
const bodySchema = z.strictObject({ from: z.enum(stages) });

/** "Majukan waktu simulasi". Fixed rules write the reply, not AI. */
export async function POST(request: Request, { params }: RouteContext<"/api/cases/[id]/advance">) {
  return guarded("POST /api/cases/[id]/advance", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");

    const { sessionId, caseId } = visitor;
    const [found, appeal] = await Promise.all([
      getCase(sessionId, caseId),
      getAppeal(sessionId, caseId),
    ]);
    if (!found || !appeal) return problem("not_found");
    if (!appeal.submission) return problem("not_sent");
    const reply = simulatedReply(appeal.submission.rating, found.checks);
    const result = await advanceSimulation(sessionId, caseId, body.data.from, reply);
    return result === "ok" ? appealResponse(sessionId, caseId) : problem(result);
  });
}
