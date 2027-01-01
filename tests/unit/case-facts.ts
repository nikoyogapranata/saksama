import type { CaseFacts, CheckedFact } from "@/lib/checklist";

export const PLACE = "Graha Lintang Sembada";
export const wib = (time: string) => `2027-01-02T${time}:00+07:00`;

export const fact = (change: Partial<CheckedFact>): CheckedFact => ({
  evidenceId: "x", kind: "photo", type: "other", statement: "s", occurredAt: null,
  orderCode: null, place: null, sourceText: null, confidence: "high", ...change,
});

/** Budi's case with photo 05 only. Every test changes one thing. */
export const budi = {
  pickup: fact({ evidenceId: "order", kind: "order", type: "pickup", occurredAt: wib("12:04"), orderCode: "OJN-482913", place: "Warung" }),
  destination: fact({ evidenceId: "order", kind: "order", type: "other", orderCode: "OJN-482913", place: PLACE }),
  arrival: fact({ evidenceId: "location", kind: "location", type: "arrival", occurredAt: wib("12:21"), place: PLACE }),
  contact: fact({ evidenceId: "calls", kind: "call_log", type: "contact", occurredAt: wib("12:22") }),
  handover: fact({ evidenceId: "photo5", type: "handover", statement: "Makanan di meja satpam.", occurredAt: wib("12:36") }),
  message: fact({
    evidenceId: "chat", kind: "chat", type: "message", occurredAt: wib("12:37"),
    sourceText: "Kak, makanannya saya titipkan di meja satpam lobi ya.",
  }),
};
/** Photo 07: the name and the desk together. */
export const photo7 = [
  fact({ evidenceId: "photo7", type: "place", place: PLACE.toUpperCase(), sourceText: PLACE.toUpperCase() }),
  fact({ evidenceId: "photo7", type: "handover", statement: "Makanan di meja satpam.", sourceText: "SATPAM" }),
];

export function facts(change: Partial<Record<keyof typeof budi, CheckedFact | null>> = {}, ...extra: CheckedFact[]): CaseFacts {
  const all = Object.values({ ...budi, ...change }).filter((f): f is CheckedFact => f !== null);
  return { orderCode: "OJN-482913", reportedAt: wib("13:10"), facts: [...all, ...extra], answers: [] };
}
