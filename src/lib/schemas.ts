import { z } from "zod";

export const caseStates = [
  "baru",
  "membaca",
  "memeriksa",
  "menunggu_bukti",
  "menunggu_penjelasan",
  "menulis",
  "menunggu_persetujuan",
  "terkirim",
  "dijawab",
  "dibatalkan",
] as const;

export const ratings = ["kuat", "belum_jelas", "lemah"] as const;

export const factTypes = [
  "pickup",
  "arrival",
  "contact",
  "handover",
  "message",
  "place",
  "admission",
  "other",
] as const;

/** One fact the AI read from one piece of evidence. */
export const factSchema = z.object({
  type: z.enum(factTypes),
  statement: z.string().min(1),
  occurredAt: z.iso.datetime({ offset: true }).nullable(),
  orderCode: z.string().nullable(),
  place: z.string().nullable(),
  sourceText: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
});

/** The appeal draft. Code must still check that every claim has a source. */
export const draftSchema = z.object({
  opening: z.string().min(1),
  claims: z.array(
    z.object({
      text: z.string().min(1),
      evidenceIds: z.array(z.string()),
      statementIds: z.array(z.string()),
    }),
  ),
  gaps: z.array(z.string()),
  request: z.string().min(1),
});

export type CaseState = (typeof caseStates)[number];
export type Rating = (typeof ratings)[number];
export type Fact = z.infer<typeof factSchema>;
export type Draft = z.infer<typeof draftSchema>;
