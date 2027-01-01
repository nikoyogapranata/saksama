import { describe, expect, it } from "vitest";
import { checkEvidence, rate, type CaseFacts, type CheckId, type CheckResult } from "@/lib/checklist";
import { budi, fact, facts, photo7, PLACE, wib } from "./case-facts";

const resultOf = (input: CaseFacts, item: CheckId) =>
  checkEvidence(input).find((check) => check.item === item)?.result;
const rating = (input: CaseFacts) => rate(checkEvidence(input));

describe("Budi's story", () => {
  it("is Belum jelas with photo 05, because only the building is missing", () => {
    const checks = checkEvidence(facts());
    expect(checks.filter(({ result }) => result !== "met")).toMatchObject([{ item: "R5", result: "missing" }]);
    expect(rate(checks)).toBe("belum_jelas");
  });

  it("is Kuat with photo 07", () => {
    expect(rating(facts({}, ...photo7))).toBe("kuat");
  });
});

describe("each item", () => {
  const order = "OJN-000000";
  it.each<[string, CheckId, CheckResult, CaseFacts]>([
    ["no pickup", "R1", "missing", facts({ pickup: null })],
    ["pickup of another order", "R1", "conflict", facts({ pickup: { ...budi.pickup, orderCode: order } })],
    ["pickup without an order number", "R1", "unverified", facts({ pickup: { ...budi.pickup, orderCode: null } })],
    ["pickup that is hard to read", "R1", "unverified", facts({ pickup: { ...budi.pickup, confidence: "low" } })],
    ["pickup without a time", "R1", "unverified", facts({ pickup: { ...budi.pickup, occurredAt: null } })],
    ["no arrival", "R2", "missing", facts({ arrival: null })],
    ["arrival somewhere else", "R2", "conflict", facts({ arrival: { ...budi.arrival, place: "Menara Lain" } })],
    ["arrival without a place", "R2", "unverified", facts({ arrival: { ...budi.arrival, place: null } })],
    ["arrival before pickup", "R2", "conflict", facts({ arrival: { ...budi.arrival, occurredAt: wib("12:03") } })],
    ["arrival at the same minute as pickup", "R2", "met", facts({ arrival: { ...budi.arrival, occurredAt: wib("12:04") } })],
    ["no call", "R3", "missing", facts({ contact: null })],
    ["a call only after the handover", "R3", "missing", facts({ contact: { ...budi.contact, occurredAt: wib("12:40") } })],
    ["no handover photo", "R4", "missing", facts({ handover: null })],
    ["a handover that is only said in a chat", "R4", "missing", facts({ handover: { ...budi.handover, kind: "chat" } })],
    ["a photo from before pickup", "R4", "conflict", facts({ handover: { ...budi.handover, occurredAt: wib("11:50") } })],
    ["a photo from before arrival", "R4", "conflict", facts({ handover: { ...budi.handover, occurredAt: wib("12:10") } })],
    ["a photo from after the report", "R4", "conflict", facts({ handover: { ...budi.handover, occurredAt: wib("13:11") } })],
    ["a photo without a time", "R4", "unverified", facts({ handover: { ...budi.handover, occurredAt: null } })],
    ["no message", "R6", "missing", facts({ message: null })],
    ["a message that does not say where the food is", "R6", "unverified", facts({ message: { ...budi.message, sourceText: "Saya sudah sampai." } })],
    ["a message from before the handover", "R6", "unverified", facts({ message: { ...budi.message, occurredAt: wib("12:30") } })],
  ])("%s: %s is %s", (_, item, result, input) => {
    expect(resultOf(input, item)).toBe(result);
    expect(rate(checkEvidence({ ...input, facts: [...input.facts, ...photo7] }))).toBe(
      result === "met" ? "kuat" : "belum_jelas",
    );
  });

  it("ignores another order when the right one is there too", () => {
    const other = { ...budi.pickup, evidenceId: "other", orderCode: order };
    expect(resultOf(facts({}, other), "R1")).toBe("met");
  });

  it("lets one conflict spoil an item that is met elsewhere", () => {
    const early = { ...budi.handover, evidenceId: "photo8", occurredAt: wib("11:00") };
    expect(resultOf(facts({}, early), "R4")).toBe("conflict");
  });
});

describe("R5: the building", () => {
  const [name, desk] = photo7;
  it("does not accept the destination on the order or location screen", () => {
    expect(resultOf(facts(), "R5")).toBe("missing");
    const screens = [
      { ...name, evidenceId: "order", kind: "order" },
      { ...name, evidenceId: "location", kind: "location", statement: "Meja satpam." },
    ];
    expect(resultOf(facts({}, ...screens), "R5")).toBe("missing");
  });

  it("does not accept the building's name alone", () => {
    expect(resultOf(facts({}, name), "R5")).toBe("unverified");
    expect(rating(facts({}, name))).toBe("belum_jelas");
  });

  it("does not combine the name in one photo with the desk in another", () => {
    expect(resultOf(facts({}, name, { ...desk, evidenceId: "photo8" }), "R5")).toBe("unverified");
  });

  it("does not accept a desk or a name that is hard to read", () => {
    expect(resultOf(facts({}, name, { ...desk, confidence: "low" }), "R5")).toBe("unverified");
    expect(resultOf(facts({}, { ...name, confidence: "low" }, desk), "R5")).toBe("unverified");
  });

  it("does not take food left somewhere else for the security desk", () => {
    const shelf = { ...desk, statement: "Makanan di rak lobi.", sourceText: null };
    expect(resultOf(facts({}, name, shelf), "R5")).toBe("unverified");
  });

  it("accepts a desk that only the text in the image names", () => {
    const text = { ...name, sourceText: `${PLACE} SATPAM` };
    expect(resultOf(facts({}, text), "R5")).toBe("met");
  });

  it("sees another building as a conflict, and half a name as unclear", () => {
    expect(resultOf(facts({}, { ...name, place: "Menara Lain" }, desk), "R5")).toBe("conflict");
    expect(resultOf(facts({}, { ...name, place: "Graha" }, desk), "R5")).toBe("unverified");
  });
});

describe("Lemah", () => {
  const text = "Maaf kak, makanannya saya makan sendiri.";
  const admission = fact({ evidenceId: "chat", kind: "chat", type: "admission", sourceText: text });
  const ownMessage = { ...budi.message, sourceText: `${text} 12.37` };
  const withAnswer = (input: CaseFacts, choice: "yes" | "no"): CaseFacts => ({
    ...input, answers: [{ item: "V1", choice }],
  });

  it("needs a clear confession in the driver's own message", () => {
    const input = facts({ message: ownMessage }, admission, ...photo7);
    expect(resultOf(input, "V1")).toBe("conflict");
    expect(rating(input)).toBe("lemah");
  });

  it("never takes the customer's accusation for a confession", () => {
    const accusation = { ...admission, sourceText: "Makanan saya dimakan driver ya?" };
    const input = facts({}, accusation, ...photo7);
    expect(resultOf(input, "V1")).toBe("unverified");
    expect(rating(input)).toBe("belum_jelas");
  });

  it.each<[string, CaseFacts]>([
    ["an uncertain confession", facts({ message: ownMessage }, { ...admission, confidence: "medium" })],
    ["a confession without visible text", facts({ message: ownMessage }, { ...admission, sourceText: null })],
    ["a whole chat instead of one message", facts({ message: ownMessage }, { ...admission, sourceText: `${text} Kok begitu?` })],
    ["a message from another image", facts({ message: { ...ownMessage, evidenceId: "chat2" } }, admission)],
    ["an author that is hard to read", facts({ message: { ...ownMessage, confidence: "medium" } }, admission)],
    ["a photo instead of a chat", facts({ message: ownMessage }, { ...admission, kind: "photo" })],
  ])("is not given for %s", (_, input) => {
    expect(resultOf(input, "V1")).toBe("unverified");
    expect(rating(input)).toBe("belum_jelas");
  });

  it("follows the driver's own answer, but a denial never makes the case Kuat", () => {
    const unclear = facts({}, admission, ...photo7);
    expect(rating(withAnswer(unclear, "yes"))).toBe("lemah");
    expect(rating(withAnswer(unclear, "no"))).toBe("belum_jelas");
    const clear = facts({ message: ownMessage }, admission);
    expect(rating(withAnswer(clear, "no"))).toBe("lemah");
  });
});
