import { describe, expect, it } from "vitest";
import { checkEvidence, checkIds } from "@/lib/checklist";
import { allowedSteps, questionKinds, questionText } from "@/lib/next-step";
import { budi, fact, facts, photo7, wib } from "./case-facts";

const ids = (input: ReturnType<typeof facts>, asked: string[] = []) =>
  allowedSteps(checkEvidence(input), asked).map(({ id }) => id);

describe("allowed next steps", () => {
  it("offers Budi's missing building first, or to continue", () => {
    expect(ids(facts())).toEqual(["ask:R5", "continue"]);
  });

  it("only continues when nothing is missing", () => {
    expect(ids(facts({}, ...photo7))).toEqual(["continue"]);
  });

  it("never asks for the same item twice, and at most three times", () => {
    const bare = facts({ contact: null, handover: null, message: null });
    expect(ids(bare)).toEqual(["ask:R3", "ask:R4", "ask:R5", "ask:R6", "continue"]);
    expect(ids(bare, ["R3"])).toEqual(["ask:R4", "ask:R5", "ask:R6", "continue"]);
    expect(ids(bare, ["R3", "R4", "R5"])).toEqual(["continue"]);
  });

  it("puts a conflict before missing evidence, and asks to explain it", () => {
    const input = facts({ handover: { ...budi.handover, occurredAt: wib("11:50") } });
    expect(allowedSteps(checkEvidence(input), [])[0]).toEqual({ id: "ask:R4", item: "R4", kind: "explanation" });
  });

  it("must ask about an unclear confession, and nothing else", () => {
    const unclear = fact({ evidenceId: "chat", kind: "chat", type: "admission" });
    expect(allowedSteps(checkEvidence(facts({}, unclear)), [])).toEqual([
      { id: "ask:V1", item: "V1", kind: "confirmation" },
    ]);
  });

  it("asks nothing more in a weak case", () => {
    const input = { ...facts({}, fact({ type: "admission" })), answers: [{ item: "V1", choice: "yes" as const }] };
    expect(ids(input)).toEqual(["continue"]);
  });

  it("never promises anything in a question", () => {
    for (const item of checkIds) for (const kind of questionKinds) {
      expect(questionText(item, kind)).not.toMatch(/pasti|dijamin|akun|diterima/i);
    }
  });
});
