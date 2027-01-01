import "server-only";
import { createHash } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import type { Choice } from "./choose-step";
import type { AiDraft } from "./draft";
import type { SeenFacts, SeenNotice } from "./read-evidence";
import { sampleCase, sampleHash, scenarios } from "./samples";
import type { Fact } from "./schemas";

// Answers from case.json, without AI. For development and tests only. Every
// result is stored with the source "mock", so it can never pass as a real reading.

const statements: Record<Fact["type"], string> = {
  pickup: "Makanan diambil dari restoran.",
  arrival: "Sampai di tujuan.",
  contact: "Menelepon pelanggan 5 kali.",
  handover: "Makanan ada di meja satpam.",
  message: "Memberi tahu pelanggan bahwa makanan dititipkan di meja satpam.",
  place: "Foto menunjukkan nama gedung dan meja satpam.",
  admission: "Ada pengakuan.",
  other: "Tujuan pengantaran tertulis di layar.",
};

/** Picks the first option, because code puts the safest one first. */
function choiceFor(situation: string): Choice {
  const { options } = JSON.parse(situation) as { options: { id: string }[] };
  return { optionId: options[0].id, reason: "[Tiruan] Hal ini paling penting untuk dilengkapi." };
}

type DraftSources = {
  sources: { code: string; facts: { statement: string }[] }[];
  mustCover: { sources: string[]; mention: string | null }[];
};

/** One claim for each source, with that source's own words. */
function draftFor({ sources, mustCover }: DraftSources): AiDraft {
  return {
    opening: "[Tiruan] Saya menulis tentang sanksi untuk pesanan ini.",
    claims: sources.slice(0, 8).map(({ code, facts }) => {
      const { statement } = facts[0];
      const missing = mustCover
        .filter((entry) => entry.sources.includes(code) && entry.mention)
        .map((entry) => entry.mention!)
        .filter((words) => !statement.toLowerCase().includes(words.toLowerCase()));
      return { text: [statement, ...missing].join(" "), sources: [code] };
    }),
    request: "[Tiruan] Mohon keputusan ini ditinjau kembali.",
  };
}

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
          statement: `[Tiruan] ${statements[fact.type]}`,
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
      const parts = prompt.flatMap((message) => (message.role === "user" ? message.content : []));
      const file = parts.find((part) => part.type === "file");
      const text = parts.find((part) => part.type === "text");
      let answer: SeenFacts | SeenNotice | Choice | AiDraft;
      if (file) {
        const bytes = file.data.type === "data" ? file.data.data : "";
        answer = answerFor(
          createHash("sha256")
            .update(typeof bytes === "string" ? Buffer.from(bytes, "base64") : bytes)
            .digest("hex"),
        );
      } else {
        const input = text?.text ?? "";
        answer = input.includes('"sources"') ? draftFor(JSON.parse(input)) : choiceFor(input);
      }
      return {
        content: [{ type: "text", text: JSON.stringify(answer) }],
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
