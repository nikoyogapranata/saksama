import { z } from "zod";
import { caseResponse, guarded, problem, visitorCase } from "@/lib/api";
import { checkIds } from "@/lib/checklist";
import { questionText, type QuestionKind } from "@/lib/next-step";
import { answerQuestion, getCase } from "@/lib/store";

const bodySchema = z.discriminatedUnion("choice", [
  z.strictObject({ item: z.enum(checkIds), choice: z.enum(["none", "yes", "no"]) }),
  z.strictObject({
    item: z.enum(checkIds),
    choice: z.literal("text"),
    text: z.string().trim().min(1).max(500),
  }),
]);
type Body = z.infer<typeof bodySchema>;

const allowed: Record<QuestionKind, Body["choice"][]> = {
  evidence: ["none"],
  explanation: ["none", "text"],
  confirmation: ["yes", "no"],
};
const fixedAnswers = {
  none: "Saya tidak punya",
  yes: "Ya, itu benar",
  no: "Bukan, itu tidak benar",
};

/** Saves the driver's answer to the open question. Evidence itself goes to /evidence. */
export async function POST(request: Request, { params }: RouteContext<"/api/cases/[id]/answer">) {
  return guarded("POST /api/cases/[id]/answer", async () => {
    const visitor = await visitorCase(params);
    const found = visitor && (await getCase(visitor.sessionId, visitor.caseId));
    if (!found) return problem("not_found");
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return problem("bad_request");

    const question = found.open_question;
    if (!question || question.item !== body.data.item) return problem("no_question");
    if (!allowed[question.kind].includes(body.data.choice)) return problem("bad_request");

    const answer = body.data.choice === "text" ? body.data.text : fixedAnswers[body.data.choice];
    const result = await answerQuestion(visitor.sessionId, visitor.caseId, {
      item: question.item,
      question: questionText(question.item, question.kind),
      choice: body.data.choice,
      answer,
      step: {
        tool: "answer",
        summary: `Jawabanmu: ${answer}.`,
        reason: "Disimpan sebagai pernyataanmu, bukan sebagai bukti.",
        duration_ms: 0,
      },
    });
    return result === "ok" ? caseResponse(visitor.sessionId, visitor.caseId) : problem(result);
  });
}
