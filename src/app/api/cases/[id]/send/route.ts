import { z } from "zod";
import { appealResponse, guarded, problem, visitorCase } from "@/lib/api";
import { sendAppeal } from "@/lib/store";

const bodySchema = z.strictObject({ hash: z.hash("sha256") });

/**
 * The only way to send. The database checks the session, the approval, the text
 * and the deadline in one transaction. Sending again returns the first submission.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/cases/[id]/send">) {
  return guarded("POST /api/cases/[id]/send", async () => {
    const visitor = await visitorCase(params);
    if (!visitor) return problem("not_found");
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");
    const { sessionId, caseId } = visitor;
    const result = await sendAppeal(sessionId, caseId, body.data.hash, {
      tool: "send",
      summary: "Kamu mengirim surat. Isinya sama persis dengan yang kamu setujui.",
      reason: "Hanya kamu yang bisa mengirim, bukan AI.",
      duration_ms: 0,
    });
    return result === "ok" ? appealResponse(sessionId, caseId) : problem(result);
  });
}
