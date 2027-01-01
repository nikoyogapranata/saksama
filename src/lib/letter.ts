import { z } from "zod";
import type { Check, CheckId } from "./checklist";

// The letter to OjekNusa. Code puts it together, so the driver approves, and the
// database stores, exactly the same text.

const partSchema = z.object({
  text: z.string().min(1),
  evidenceIds: z.array(z.string()),
  statementIds: z.array(z.string()),
  /** The driver wrote or changed this text himself. */
  own: z.boolean(),
});
export const letterSchema = z.object({
  /** An explanation is for a weak case: it tells what went wrong and denies nothing. */
  kind: z.enum(["appeal", "explanation"]),
  orderCode: z.string(),
  opening: partSchema,
  claims: z.array(partSchema),
  /** Written by code from the checklist. Neither the AI nor the driver can change them. */
  gaps: z.array(z.string()),
  request: partSchema,
  source: z.object({ by: z.enum(["live", "saved", "mock"]), model: z.string() }),
});
export type Part = z.infer<typeof partSchema>;
export type Letter = z.infer<typeof letterSchema>;

/** Who wrote the draft. A saved or made-up draft is never shown as a live one. */
export function writerLabel({ by, model }: Letter["source"]): string {
  switch (by) {
    case "live":
      return `Ditulis AI (${model})`;
    case "saved":
      return `Hasil tersimpan, ditulis AI sebelumnya (${model})`;
    case "mock":
      return "Data tiruan, bukan AI";
  }
}

const gapSentences: Record<CheckId, string> = {
  R1: "Saya belum bisa membuktikan bahwa makanan diambil.",
  R2: "Saya belum bisa membuktikan bahwa saya sampai di tujuan.",
  R3: "Saya belum bisa membuktikan bahwa saya menghubungi pelanggan sebelum menitipkan makanan.",
  R4: "Saya belum bisa membuktikan penyerahan atau penitipan makanan.",
  R5: "Saya belum bisa membuktikan bahwa tempat penitipan adalah gedung tujuan.",
  R6: "Saya belum bisa membuktikan bahwa pelanggan diberi tahu.",
  V1: "Di bukti ada tulisan yang mirip pengakuan. Penulis atau maksudnya belum jelas.",
};
const conflicts: Partial<Record<CheckId, string>> = {
  V1: "Bukti atau pernyataan saya sendiri membenarkan pelanggaran ini.",
};

/** What the evidence does not show, in the driver's voice. */
export function gapsFrom(checks: Pick<Check, "item" | "result">[]): string[] {
  return checks
    .filter(({ result }) => result !== "met")
    .map(({ item, result }) =>
      result === "conflict"
        ? (conflicts[item] ?? `${gapSentences[item]} Ada bukti yang tidak cocok.`)
        : gapSentences[item],
    );
}

/** The exact text that is approved and sent. */
export function renderLetter(letter: Letter, labels: Map<string, string>): string {
  const withSource = (part: Part) => {
    if (part.own) return `${part.text} (Pernyataan saya)`;
    const names = [...new Set(part.evidenceIds.map((id) => labels.get(id) ?? "Bukti"))];
    if (part.statementIds.length > 0) names.push("pernyataan saya");
    return names.length > 0 ? `${part.text} (Bukti: ${names.join(", ")})` : part.text;
  };
  return [
    `${letter.kind === "appeal" ? "Banding" : "Surat penjelasan"} untuk pesanan ${letter.orderCode}`,
    withSource(letter.opening),
    letter.claims.map((claim, index) => `${index + 1}. ${withSource(claim)}`).join("\n"),
    letter.gaps.length > 0
      ? `Yang perlu saya sampaikan dengan jujur:\n${letter.gaps.map((gap) => `- ${gap}`).join("\n")}`
      : "",
    withSource(letter.request),
  ]
    .filter((block) => block !== "")
    .join("\n\n");
}

const MAX_PART = 600;
/** One line, so typed text can never look like another part of the letter. */
const line = z.string().max(MAX_PART).transform((text) => text.replace(/\s+/g, " ").trim());
export const editSchema = z.strictObject({
  draftId: z.uuid(),
  opening: line.pipe(z.string().min(1)),
  /** One text for each claim, in order. An empty text removes the claim. */
  claims: z.array(line).max(20),
  request: line.pipe(z.string().min(1)),
  /** The driver's own explanation. Empty means none. */
  addition: line.default(""),
});
export type Edit = z.infer<typeof editSchema>;

/**
 * Applies the driver's changes. Changed text becomes his own statement and loses
 * its link to the evidence. Returns null when the edit does not fit this letter.
 */
export function applyEdit(
  letter: Letter,
  edit: Edit,
  newId: () => string,
): { letter: Letter; statements: { id: string; text: string }[]; changed: boolean } | null {
  if (edit.claims.length !== letter.claims.length) return null;
  const statements: { id: string; text: string }[] = [];
  const own = (text: string): Part => {
    const id = newId();
    statements.push({ id, text });
    return { text, evidenceIds: [], statementIds: [id], own: true };
  };
  const change = (part: Part, text: string) => (text === part.text ? part : own(text));

  const claims = letter.claims.flatMap((claim, i) =>
    edit.claims[i] === "" ? [] : [change(claim, edit.claims[i])],
  );
  const removed = claims.length < letter.claims.length;
  if (edit.addition !== "") claims.push(own(edit.addition));
  if (claims.length === 0) return null;
  const next: Letter = {
    ...letter,
    opening: change(letter.opening, edit.opening),
    claims,
    request: change(letter.request, edit.request),
  };
  return { letter: next, statements, changed: removed || statements.length > 0 };
}
