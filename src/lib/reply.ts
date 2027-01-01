import { z } from "zod";
import type { Check } from "./checklist";
import { itemNames } from "./choose-step";
import type { Rating } from "./schemas";

/** SPEC section 9: OjekNusa's reply comes from fixed rules, not AI. */
export const replySchema = z.object({
  accepted: z.boolean(),
  rule: z.enum(["ON-04", "ON-05"]),
  reason: z.string(),
  missing: z.array(z.string()),
});
export type Reply = z.infer<typeof replySchema>;

export function simulatedReply(rating: Rating, checks: Pick<Check, "item" | "result">[]): Reply {
  switch (rating) {
    case "kuat":
      return {
        accepted: true,
        rule: "ON-04",
        reason: "Driver sudah mencoba menelepon, menitipkan makanan ke petugas keamanan, dan memberi tahu pelanggan.",
        missing: [],
      };
    case "belum_jelas":
      return {
        accepted: false,
        rule: "ON-04",
        reason: "Bukti penitipan belum lengkap.",
        missing: checks
          .filter(({ result }) => result !== "met")
          .map(({ item }) => `Belum terbukti: ${itemNames[item]}.`),
      };
    case "lemah":
      return {
        accepted: false,
        rule: "ON-05",
        reason: "Bukti membenarkan bahwa makanan tidak diserahkan.",
        missing: [],
      };
  }
}
