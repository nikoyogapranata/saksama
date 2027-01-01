import { z } from "zod";
import { accusationTypes, factTypes } from "./schemas";
import { atWib, clockTimePattern, wibDate } from "./wib";

const time = z.string().regex(clockTimePattern);

/** What a correct reading of one image must contain. Never sent to the AI. */
const expectedFactSchema = z.strictObject({
  type: z.enum(factTypes),
  /** Left out = not checked. null = must be empty. */
  time: time.nullable().optional(),
  orderCode: z.string().nullable().optional(),
  place: z.string().nullable().optional(),
  /** The statement must contain at least one of these words. */
  mentions: z.array(z.string()).optional(),
});

/** Shape of evidence/<case>/case.json. */
export const sampleCaseSchema = z.object({
  scenario: z.string(),
  orderCode: z.string(),
  driver: z.string(),
  customer: z.string(),
  restaurant: z.string(),
  destination: z.string(),
  orderDaysAgo: z.number().int().positive(),
  sanctionDaysAgo: z.number().int().positive(),
  sanctionTime: time,
  notice: z.object({
    file: z.string(),
    accusationType: z.enum(accusationTypes),
    reportTime: time,
  }),
  evidence: z.array(
    z.object({
      file: z.string(),
      kind: z.enum(["order", "location", "call_log", "photo", "chat", "other"]),
      label: z.string(),
      addedLater: z.boolean(),
      expect: z.array(expectedFactSchema).min(1),
      /** Fact types that are also correct for this image, but not required. */
      alsoAllowed: z.array(z.enum(factTypes)).default([]),
      /** The photo must be enough for R5: the building and the security desk together. */
      provesPlace: z.boolean().default(false),
    }),
  ),
});

export type SampleCase = z.infer<typeof sampleCaseSchema>;
export type ExpectedFact = z.infer<typeof expectedFactSchema>;

/**
 * Sample dates move with the clock, so the case never expires before a demo.
 * Evidence times belong to orderDate. The deadline counts from sanctionedAt.
 */
export function sampleCaseDates(
  sample: Pick<SampleCase, "orderDaysAgo" | "sanctionDaysAgo" | "sanctionTime">,
  now: Date,
) {
  const sanctionDate = wibDate(now, sample.sanctionDaysAgo);
  return {
    orderDate: wibDate(now, sample.orderDaysAgo),
    sanctionDate,
    sanctionedAt: new Date(atWib(sanctionDate, sample.sanctionTime)),
  };
}
