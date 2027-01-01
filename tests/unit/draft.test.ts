import { describe, expect, it } from "vitest";
import { AiUnavailableError, callModels, noQuota } from "@/lib/call-models";
import {
  checkDraft, DRAFT_PROMPT_VERSION, draftInput, draftPromptFingerprint, DraftRejectedError,
  draftWriter, toLetter, usableSavedDraft, type AiDraft,
} from "@/lib/draft";
import { mockModel } from "@/lib/mock-model";
import { apiError, fakeModel } from "./fake-model";
import { PLACE, wib } from "./case-facts";

const seen = (type: string, statement: string, more: object = {}) => ({
  type, statement, occurred_at: null, order_code: null, place: null, source_text: null,
  confidence: "high", ...more,
});
const proof = (id: string, kind: string, ...facts: object[]) => ({
  id, kind, label: id, sha256: `sha-${id}`, read_status: "read", facts,
});
const evidence = [
  proof("order", "order", seen("pickup", "Makanan diambil.", { occurred_at: wib("12:04"), order_code: "OJN-482913" })),
  proof("location", "location", seen("arrival", "Sampai di lobi.", { occurred_at: wib("12:21"), place: PLACE })),
  proof("calls", "call_log", seen("contact", "Menelepon 5 kali.", { occurred_at: wib("12:22") })),
  proof("photo5", "photo", seen("handover", "Makanan di meja satpam.", { occurred_at: wib("12:36") })),
];
const admission = proof("chat", "chat", seen("admission", "Driver memakan makanan itu."));
const input = (change: object = {}, gaps: string[] = []) =>
  draftInput(
    { evidence, statements: [], rating: "belum_jelas", checks: [], ...change } as never,
    "OJN-482913", gaps, PLACE,
  );
const good: AiDraft = {
  opening: "Saya mengajukan banding untuk pesanan OJN-482913.",
  claims: [
    { text: "Saya mengambil makanan pada jam 12.04.", sources: ["B1"] },
    { text: `Saya tiba di ${PLACE} pada jam 12:21.`, sources: ["B2"] },
    { text: "Foto menunjukkan jam 12.36 saat makanan di meja satpam.", sources: ["B4"] },
  ],
  request: "Mohon keputusan ini ditinjau kembali.",
};
const claim = (text: string, sources: string[] = ["B1"]) => ({ ...good, claims: [{ text, sources }] });

describe("checking a draft", () => {
  it("accepts claims that their sources show", () => {
    expect(checkDraft(good, input())).toEqual([]);
    expect(checkDraft(claim("Saya menelepon lima kali.", ["B3"]), input())).toEqual([]);
  });

  it.each([
    ["no source", claim("Saya mengambil makanan.", []), "no source"],
    ["a code that does not exist", claim("Saya mengambil makanan.", ["B9"]), '"B9" is not a valid'],
    ["a statement code when he said nothing", claim("Saya mengambil makanan.", ["B1", "P1"]), '"P1" is not a valid'],
    ["a label instead of a code", claim("Saya mengambil makanan.", ["Riwayat pesanan"]), "not a valid"],
    ["a time from another source", claim("Saya tiba jam 12.21.", ["B1"]), '"12.21"'],
    ["another order number", claim("Pesanan OJN-111111 diambil."), "order number"],
    ["an invented name", claim("Saya tiba di Menara Kencana Jaya.", ["B2"]), "name"],
    ["a wrong count", claim("Saya menelepon 7 kali.", ["B3"]), '"7"'],
    ["a wrong count in words", claim("Saya menelepon tujuh kali.", ["B3"]), '"tujuh"'],
    ["a photo time as a fact", claim("Makanan dititipkan jam 12.36.", ["B4"]), "Foto menunjukkan"],
    ["an unproven building", claim(`Makanan saya titipkan di ${PLACE}.`, ["B2"]), "left in that building"],
    ["an unproven building, in other words", claim(`Saya menitipkan makanan di ${PLACE}.`, ["B2"]), "left in that building"],
    ["a promise", { ...good, request: "Akun saya pasti dipulihkan." }, "promises"],
    ["a fact in the opening", { ...good, opening: "Saya tiba jam 12.21." }, "opening"],
    ["no claims", { ...good, claims: [] }, "Write 1 to 8"],
  ])("rejects %s", (_, draft, problem) => {
    expect(checkDraft(draft, input()).join()).toContain(problem);
  });

  it("never lets a weak case deny the violation or hide it", () => {
    const weak = input({ rating: "lemah", evidence: [...evidence, admission] });
    expect(weak.kind).toBe("explanation");
    const honest = { ...good, claims: [{ text: "Saya memakan makanan itu.", sources: ["B5"] }] };
    expect(checkDraft(honest, weak)).toEqual([]);
    expect(checkDraft({ ...honest, request: "Saya tidak bersalah." }, weak).join()).toContain("denies");
    for (const text of ["Makanan sudah diantar.", "Makanan sudah saya serahkan.", "Saya telah menitipkan makanan."]) {
      expect(checkDraft({ ...honest, request: text }, weak).join(), text).toContain("denies");
    }
    const admits = { ...honest, claims: [{ text: "Saya memakan makanan itu. Makanan tidak saya serahkan.", sources: ["B5"] }] };
    expect(checkDraft(admits, weak)).toEqual([]);
    expect(checkDraft(claim("Saya mengambil makanan."), weak).join()).toContain("what went wrong");
  });

  it("gives an unclear confession and a discarded letter's text to nobody", () => {
    const text = JSON.stringify(
      input({
        evidence: [...evidence, admission],
        statements: [
          { id: "a", item: "draft", question: "q", choice: "text", answer: "Teks lama." },
          { id: "b", item: "R3", question: "q", choice: "none", answer: "Saya tidak punya." },
        ],
      }).sources,
    );
    expect(text).not.toMatch(/memakan|Teks lama|tidak punya/);
  });
});

describe("writing a draft", () => {
  const bad = claim("Saya tiba jam 09.00.", ["B1"]);
  const write = (main: unknown[], spare: unknown[]) => {
    const models = [fakeModel(...main), fakeModel(...spare)];
    const result = callModels(
      [{ name: "main", model: models[0] }, { name: "spare", model: models[1] }],
      noQuota, draftWriter(input()),
    );
    return { result, calls: () => models.map((m) => m.doGenerateCalls.length) };
  };

  it("tries once more after a rejection, and says what was wrong", async () => {
    const models = fakeModel(bad, good);
    const { value } = await callModels([{ name: "main", model: models }], noQuota, draftWriter(input()));
    expect(value).toEqual(good);
    expect(JSON.stringify(models.doGenerateCalls[1].prompt)).toContain("09.00");
  });

  it("stops after the second rejection, also on another model", async () => {
    const twice = write([bad, bad], []);
    await expect(twice.result).rejects.toThrow(DraftRejectedError);
    expect(twice.calls()).toEqual([2, 0]);
    const both = write([bad, apiError(503)], [bad]);
    await expect(both.result).rejects.toThrow(DraftRejectedError);
  });

  it("uses the other model when the first one fails", async () => {
    expect((await write([apiError(503), apiError(503)], [good]).result).model).toBe("spare");
    await expect(write([apiError(503), apiError(503)], [apiError(503)]).result).rejects.toThrow(AiUnavailableError);
  });
});

describe("a complete letter", () => {
  const chat = proof("chat", "chat", seen("message", "Mengirim pesan.", {
    occurred_at: wib("12:37"), source_text: "Makanannya saya titipkan di meja satpam lobi ya.",
  }));
  const photo7 = proof("photo7", "photo", seen("place", "Nama gedung terlihat.", { place: PLACE.toUpperCase() }));
  const met = (item: string, id: string) => ({ item, result: "met", evidence_ids: [id] });
  const checks = [
    met("R1", "order"), met("R2", "location"), met("R3", "calls"),
    met("R4", "photo5"), met("R5", "photo7"), met("R6", "chat"),
  ];
  const kuat = (change: object = {}) => input({ rating: "kuat", evidence: [...evidence, chat, photo7], checks, ...change });
  const claims = [
    { text: "Saya mengambil makanan jam 12.04.", sources: ["B1"] },
    { text: "Saya sampai di tujuan jam 12.21.", sources: ["B2"] },
    { text: "Saya menelepon pelanggan lima kali.", sources: ["B3"] },
    { text: "Foto menunjukkan jam 12.36 dan makanan di meja satpam.", sources: ["B4"] },
    { text: `Foto lain menunjukkan nama ${PLACE}.`, sources: ["B6"] },
    { text: "Saya mengirim pesan bahwa makanan dititipkan.", sources: ["B5"] },
  ];
  const full = { ...good, claims };

  it("passes, and the codes become the real ids", () => {
    expect(checkDraft(full, kuat())).toEqual([]);
    const own = { id: "said", item: "R3", question: "q", choice: "text", answer: "Saya menunggu." };
    const letter = toLetter(
      { ...full, claims: [...claims, { text: "Saya menunggu.", sources: ["P1", "B2", "B2"] }] },
      kuat({ statements: [own] }), { by: "mock", model: "m" },
    );
    expect(letter.claims[0]).toMatchObject({ evidenceIds: ["order"], statementIds: [] });
    expect(letter.claims[6]).toMatchObject({ evidenceIds: ["location"], statementIds: ["said"] });
  });

  it.each([
    [0, "Makanan diambil"], [1, "Sampai di tujuan"], [2, '"5 kali"'],
    [3, "dititipkan"], [4, PLACE], [5, "Pelanggan diberi tahu"],
  ])("is incomplete without claim %i", (index, text) => {
    const problems = checkDraft({ ...full, claims: claims.filter((_, i) => i !== index) }, kuat());
    expect(problems).toEqual([expect.stringContaining(text)]);
  });

  it("needs the words too, not only the right code", () => {
    const vague = claims.map((c, i) => (i === 2 ? { ...c, text: "Saya menelepon pelanggan." } : c));
    expect(checkDraft({ ...full, claims: vague }, kuat()).join()).toContain("5 kali");
    const lump = { ...full, claims: [{ text: "Saya sudah bekerja dengan baik.", sources: ["B1", "B2", "B3", "B4", "B5", "B6"] }] };
    expect(checkDraft(lump, kuat())).toHaveLength(6);
  });

  it("does not take a refusal for a handover", () => {
    const refused = claims.map((c, i) => (i === 3 ? { ...c, text: "Makanan tidak saya titipkan." } : c));
    expect(checkDraft({ ...full, claims: refused }, kuat()).join()).toContain("dititipkan");
  });

  it("does not ask for an item that is not met, or for any in a weak case", () => {
    const open = checks.map((c) => (c.item === "R5" ? { ...c, result: "missing" } : c));
    expect(kuat({ checks: open }).mustCover.map(({ item }) => item)).not.toContain("R5");
    expect(kuat({ rating: "lemah" }).mustCover).toEqual([]);
  });

  it("the mock model writes a complete one", async () => {
    const { value } = await callModels([{ name: "mock", model: mockModel() }], noQuota, draftWriter(kuat()));
    expect(value.claims).toHaveLength(6);
  });

  it("offers the AI only the codes of this case, and no real id", async () => {
    const model = fakeModel({ ...full, claims: [...claims, { text: "Saya menunggu.", sources: ["B9"] }].slice(1) }, full);
    await callModels([{ name: "main", model }], noQuota, draftWriter(kuat()));
    const [first, second] = model.doGenerateCalls;
    expect(JSON.stringify(first.responseFormat)).toContain('"enum":["B1","B2","B3","B4","B5","B6"]');
    expect(JSON.stringify(first.prompt)).not.toMatch(/sha-|photo5"|realId/);
    const retry = JSON.stringify(second.prompt);
    expect(retry).toContain('\\"B9\\" is not a valid source code');
    expect(retry).toContain("Makanan diambil");
    expect(retry).toContain("Valid source codes: B1, B2, B3, B4, B5, B6.");
  });
});

describe("the saved draft", () => {
  const saved = (change: object = {}) => [{
    scenario: "budi", promptVersion: DRAFT_PROMPT_VERSION, model: "m", writtenAt: "2027-01-01T00:00:00Z",
    opening: good.opening, request: good.request,
    claims: [{ text: "Saya mengambil makanan pada jam 12.04.", evidence: ["sha-order"] }], ...change,
  }];
  it("is used only for a complete case, and only when it passes the same checks", () => {
    expect(usableSavedDraft(saved(), "budi", input())?.draft.claims[0].sources).toEqual(["B1"]);
    expect(usableSavedDraft(saved(), "budi", input({}, ["Ada yang kurang."]))).toBeNull();
    expect(usableSavedDraft(saved(), "lain", input())).toBeNull();
    expect(usableSavedDraft(saved({ promptVersion: "old" }), "budi", input())).toBeNull();
    const later = [proof("order", "order", seen("pickup", "Makanan diambil.", { occurred_at: wib("12:09") }))];
    expect(usableSavedDraft(saved(), "budi", input({ evidence: later }))).toBeNull();
    expect(usableSavedDraft(saved(), "budi", input({ evidence: evidence.slice(1) }))).toBeNull();
  });
});

it("raise DRAFT_PROMPT_VERSION when this fails, then update the fingerprint", () => {
  expect(`${DRAFT_PROMPT_VERSION}:${draftPromptFingerprint()}`).toMatchInlineSnapshot(`"2:1a44080eca6f64b7166fe3d6c1d3b5ea65baa0885079fddf65b741e13dc45ea7"`);
});
