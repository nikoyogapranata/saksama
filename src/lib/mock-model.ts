import "server-only";
import { createHash } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import type { SeenFacts, SeenNotice } from "./read-evidence";
import { sampleCase, sampleHash, scenarios } from "./samples";

// Answers from case.json, without AI. For development and tests only. Every
// result is stored with the source "mock", so it can never pass as a real reading.

function answerFor(sha256: string): SeenFacts | SeenNotice {
  for (const scenario of scenarios) {
    const sample = sampleCase(scenario);
    if (sampleHash(scenario, sample.notice.file) === sha256) {
      return {
        orderCode: sample.orderCode,
        accusationType: sample.notice.accusationType,
        accusation: "[Tiruan] Makanan tidak diterima pelanggan.",
        sanction: "[Tiruan] Akun dinonaktifkan.",
        reportTime: sample.notice.reportTime,
        sanctionTime: sample.sanctionTime,
      };
    }
    const evidence = sample.evidence.find(({ file }) => sampleHash(scenario, file) === sha256);
    if (evidence) {
      return {
        facts: evidence.expect.map((fact) => ({
          type: fact.type,
          statement: `[Tiruan] ${[evidence.label, ...(fact.mentions ?? [])].join(" ")}.`,
          time: fact.time ?? null,
          orderCode: fact.orderCode ?? null,
          place: fact.place ?? null,
          sourceText: null,
          confidence: "high" as const,
        })),
      };
    }
  }
  return { facts: [] };
}

export function mockModel() {
  return new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      const files = prompt.flatMap((message) =>
        message.role === "user" ? message.content.filter((part) => part.type === "file") : [],
      );
      const data = files[0]?.data;
      const bytes = data?.type === "data" ? data.data : undefined;
      if (bytes === undefined) throw new Error("The mock model can only read images so far");
      const sha256 = createHash("sha256")
        .update(typeof bytes === "string" ? Buffer.from(bytes, "base64") : bytes)
        .digest("hex");
      return {
        content: [{ type: "text", text: JSON.stringify(answerFor(sha256)) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 0, text: 0, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}
