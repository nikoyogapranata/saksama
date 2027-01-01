import { z } from "zod";
import saved from "@/data/saved-readings.json";
import { seenFactsSchema, seenNoticeSchema } from "./read-evidence";

const base = z.object({
  file: z.string(),
  sha256: z.string(),
  promptVersion: z.string(),
  /** The model that really made this reading. It does not have to be today's model. */
  model: z.string(),
  readAt: z.iso.datetime(),
});

/** Written only by `npm run capture`, from a real AI run. Never edit one by hand. */
export const savedReadingsSchema = z.array(
  z.discriminatedUnion("kind", [
    base.extend({ kind: z.literal("notice"), seen: seenNoticeSchema }),
    base.extend({ kind: z.literal("facts"), seen: seenFactsSchema }),
  ]),
);
export type SavedReading = z.infer<typeof savedReadingsSchema>[number];

export function findReading(
  readings: SavedReading[],
  sha256: string,
  promptVersion: string,
): SavedReading | undefined {
  return readings.find((r) => r.sha256 === sha256 && r.promptVersion === promptVersion);
}

export const savedReadings = (): SavedReading[] => savedReadingsSchema.parse(saved);
