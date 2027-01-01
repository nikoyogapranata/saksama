import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";

/** Answers each call with the next item: an object to return or an error to throw. */
export function fakeModel(...answers: unknown[]) {
  let call = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      if (call >= answers.length) throw new Error("The test did not expect this AI call");
      const answer = answers[call++];
      if (answer instanceof Error) throw answer;
      return {
        content: [{ type: "text", text: JSON.stringify(answer) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

export const apiError = (statusCode: number, body?: unknown) =>
  new APICallError({
    message: "secret evidence text",
    url: "",
    requestBodyValues: {},
    statusCode,
    responseBody: body === undefined ? undefined : JSON.stringify(body),
  });

// The shape and quota name Gemini really returned on 1 January 2027.
const quotaError = (quotaId: string) =>
  apiError(429, {
    error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ violations: [{ quotaId }] }, {}] },
  });
export const dailyLimit = () =>
  quotaError("GenerateRequestsPerDayPerProjectPerModel-FreeTier");
export const minuteLimit = () =>
  quotaError("GenerateRequestsPerMinutePerProjectPerModel-FreeTier");
