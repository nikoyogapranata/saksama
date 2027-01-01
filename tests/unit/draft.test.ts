import { describe, expect, it } from "vitest";
import { AiUnavailableError, callModels, noQuota } from "@/lib/call-models";
import {
  checkDraft, DRAFT_PROMPT_VERSION, draftInput, draftPromptFingerprint, DraftRejectedError,
  draftWriter, usableSavedDraft, type AiDraft,
} from "@/lib/draft";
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
    { text: "Saya mengambil makanan pada jam 12.04.", evidenceIds: ["E1"], statementIds: [] },
    { text: `Saya tiba di ${PLACE} pada jam 12:21.`, evidenceIds: ["E2"], statementIds: [] },
    { text: "Foto menunjukkan jam 12.36 saat makanan di meja satpam.", evidenceIds: ["E4"], statementIds: [] },
  ],
  request: "Mohon keputusan ini ditinjau kembali.",
};
const claim = (text: string, evidenceIds: string[] = ["E1"], statementIds: string[] = []) => ({
  ...good, claims: [{ text, evidenceIds, statementIds }],
});

describe("checking a draft", () => {
  it("accepts claims that their sources show", () => {
    expect(checkDraft(good, input())).toEqual([]);
    expect(checkDraft(claim("Saya menelepon lima kali.", ["E3"]), input())).toEqual([]);
  });

  it.each([
    ["no source", claim("Saya mengambil makanan.", []), "no source"],
    ["an unknown source", claim("Saya mengambil makanan.", ["E9"]), "does not exist"],
    ["evidence named as a statement", claim("Saya mengambil makanan.", [], ["E1"]), "does not exist"],
    ["a time from another source", claim("Saya tiba jam 12.21.", ["E1"]), '"12.21"'],
    ["another order number", claim("Pesanan OJN-111111 diambil."), "order number"],
    ["an invented name", claim("Saya tiba di Menara Kencana Jaya.", ["E2"]), "name"],
    ["a wrong count", claim("Saya menelepon 7 kali.", ["E3"]), '"7"'],
    ["a wrong count in words", claim("Saya menelepon tujuh kali.", ["E3"]), '"tujuh"'],
    ["a photo time as a fact", claim("Makanan dititipkan jam 12.36.", ["E4"]), "Foto menunjukkan"],
    ["an unproven building", claim(`Makanan saya titipkan di ${PLACE}.`, ["E2"]), "left in that building"],
    ["a promise", { ...good, request: "Akun saya pasti dipulihkan." }, "promises"],
    ["a fact in the opening", { ...good, opening: "Saya tiba jam 12.21." }, "opening"],
    ["no claims", { ...good, claims: [] }, "Write 2 to 6"],
  ])("rejects %s", (_, draft, problem) => {
    expect(checkDraft(draft, input()).join()).toContain(problem);
  });

  it("never lets a weak case deny the violation or hide it", () => {
    const weak = input({ rating: "lemah", evidence: [...evidence, admission] });
    expect(weak.kind).toBe("explanation");
    const honest = { ...good, claims: [{ text: "Saya memakan makanan itu.", evidenceIds: ["E5"], statementIds: [] }] };
    expect(checkDraft(honest, weak)).toEqual([]);
    expect(checkDraft({ ...honest, request: "Saya tidak bersalah." }, weak).join()).toContain("denies");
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
  const bad = claim("Saya tiba jam 09.00.", ["E1"]);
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

describe("the saved draft", () => {
  const saved = (change: object = {}) => [{
    scenario: "budi", promptVersion: DRAFT_PROMPT_VERSION, model: "m", writtenAt: "2027-01-01T00:00:00Z",
    opening: good.opening, request: good.request,
    claims: [{ text: "Saya mengambil makanan pada jam 12.04.", evidence: ["sha-order"] }], ...change,
  }];
  it("is used only for a complete case, and only when it passes the same checks", () => {
    expect(usableSavedDraft(saved(), "budi", input())?.draft.claims[0].evidenceIds).toEqual(["E1"]);
    expect(usableSavedDraft(saved(), "budi", input({}, ["Ada yang kurang."]))).toBeNull();
    expect(usableSavedDraft(saved(), "lain", input())).toBeNull();
    expect(usableSavedDraft(saved({ promptVersion: "old" }), "budi", input())).toBeNull();
    const later = [proof("order", "order", seen("pickup", "Makanan diambil.", { occurred_at: wib("12:09") }))];
    expect(usableSavedDraft(saved(), "budi", input({ evidence: later }))).toBeNull();
    expect(usableSavedDraft(saved(), "budi", input({ evidence: evidence.slice(1) }))).toBeNull();
  });
});

it("raise DRAFT_PROMPT_VERSION when this fails, then update the fingerprint", () => {
  expect(`${DRAFT_PROMPT_VERSION}:${draftPromptFingerprint()}`).toMatchInlineSnapshot(`"1:b89b5bad4ae129450bd885f598fe00a9e1a1e7e207cdc8562bb4ce616c5bfbe2"`);
});
