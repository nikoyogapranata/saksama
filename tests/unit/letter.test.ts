import { describe, expect, it } from "vitest";
import { applyEdit, editSchema, gapsFrom, renderLetter, type Letter } from "@/lib/letter";
import { simulatedReply } from "@/lib/reply";

const part = (text: string, evidenceIds: string[] = []) => ({ text, evidenceIds, statementIds: [], own: false });
const letter: Letter = {
  kind: "appeal", orderCode: "OJN-1", opening: part("Pembuka."),
  claims: [part("Satu.", ["a"]), part("Dua.", ["b"])],
  gaps: ["Saya belum bisa membuktikan X."], request: part("Mohon ditinjau."),
  source: { by: "mock", model: "mock" },
};
const labels = new Map([["a", "Foto"], ["b", "Chat"]]);
const same = { draftId: crypto.randomUUID(), opening: "Pembuka.", claims: ["Satu.", "Dua."], request: "Mohon ditinjau.", addition: "" };
const edit = (change: object = {}) => {
  let n = 0;
  return applyEdit(letter, editSchema.parse({ ...same, ...change }), () => `s${++n}`);
};
const check = (item: "R4" | "R5", result: "met" | "missing" | "conflict") => ({ item, result });

describe("the letter", () => {
  it("names every source and every gap in the exact text", () => {
    expect(renderLetter(letter, labels)).toBe(
      "Banding untuk pesanan OJN-1\n\nPembuka.\n\n1. Satu. (Bukti: Foto)\n2. Dua. (Bukti: Chat)\n\n" +
        "Yang perlu saya sampaikan dengan jujur:\n- Saya belum bisa membuktikan X.\n\nMohon ditinjau.",
    );
  });

  it("writes one gap for each item that is not met", () => {
    expect(gapsFrom([check("R4", "met")])).toEqual([]);
    expect(gapsFrom([check("R4", "missing"), check("R5", "conflict")])).toEqual([
      expect.stringContaining("penitipan makanan"), expect.stringContaining("tidak cocok"),
    ]);
  });
});

describe("editing", () => {
  it("turns only changed text into the driver's own statement", () => {
    const result = edit({ claims: ["Satu.", "Dua, menurut saya."] })!;
    expect(result.letter.claims).toEqual([
      letter.claims[0],
      { text: "Dua, menurut saya.", evidenceIds: [], statementIds: ["s1"], own: true },
    ]);
    expect(result.statements).toEqual([{ id: "s1", text: "Dua, menurut saya." }]);
    expect(renderLetter(result.letter, labels)).toContain("2. Dua, menurut saya. (Pernyataan saya)");
    expect(result.letter.gaps).toEqual(letter.gaps);
  });

  it("removes an emptied claim and adds his explanation", () => {
    const result = edit({ claims: ["", "Dua."], addition: "Saya\n- menunggu." })!;
    expect(result.letter.claims.map(({ text }) => text)).toEqual(["Dua.", "Saya - menunggu."]);
    expect(result.changed).toBe(true);
  });

  it("knows when nothing changed, and refuses an edit that does not fit", () => {
    expect(edit({ opening: " Pembuka. " })!.changed).toBe(false);
    expect(edit({ claims: ["Satu."] })).toBeNull();
    expect(edit({ claims: ["", ""] })).toBeNull();
    expect(editSchema.safeParse({ ...same, gaps: [] }).success).toBe(false);
    expect(editSchema.safeParse({ ...same, opening: "x".repeat(601) }).success).toBe(false);
  });
});

it("answers with fixed rules for each rating", () => {
  expect(simulatedReply("kuat", [])).toMatchObject({ accepted: true, rule: "ON-04" });
  expect(simulatedReply("belum_jelas", [check("R4", "met"), check("R5", "missing")])).toMatchObject({
    accepted: false, missing: ["Belum terbukti: Tempat penitipan adalah gedung tujuan."],
  });
  expect(simulatedReply("lemah", [])).toMatchObject({ accepted: false, rule: "ON-05" });
});
