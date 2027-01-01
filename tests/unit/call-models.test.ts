import { generateText, type LanguageModel } from "ai";
import { describe, expect, it, vi } from "vitest";
import { AiLimitError, AiUnavailableError, callModels, type Reservation } from "@/lib/call-models";
import { apiError, dailyLimit, fakeModel, minuteLimit } from "./fake-model";

const ask = async (model: LanguageModel) =>
  (await generateText({ model, prompt: "x", maxRetries: 0 })).text;

function setup(main: unknown[], fallback: unknown[], ...reservations: Reservation[]) {
  const models = [fakeModel(...main), fakeModel(...fallback)];
  const quota = {
    reserve: vi.fn(async () => reservations.shift() ?? ("ok" as const)),
    usedUp: vi.fn(async () => {}),
  };
  const named = [{ name: "main", model: models[0] }, { name: "spare", model: models[1] }];
  return {
    quota,
    run: () => callModels(named, quota, ask),
    calls: () => models.map((model) => model.doGenerateCalls.length),
  };
}

describe("choosing the model", () => {
  it("retries the main model once, and counts both calls", async () => {
    const t = setup([apiError(503), "a"], []);
    expect(await t.run()).toEqual({ value: '"a"', model: "main" });
    expect(t.quota.reserve).toHaveBeenCalledTimes(2);
  });

  it("uses the fallback after two failures", async () => {
    const t = setup([apiError(503), apiError(503)], ["b"]);
    expect(await t.run()).toEqual({ value: '"b"', model: "spare" });
    expect(t.quota.reserve.mock.calls).toEqual([["main"], ["main"], ["spare"]]);
  });

  it("goes straight to the fallback on a daily limit, and remembers it", async () => {
    const t = setup([dailyLimit()], ["b"]);
    expect((await t.run()).model).toBe("spare");
    expect(t.calls()).toEqual([1, 1]);
    expect(t.quota.usedUp.mock.calls).toEqual([["main"]]);
  });

  it("does not treat a limit per minute as used up for the day", async () => {
    const t = setup([minuteLimit()], ["b"]);
    expect((await t.run()).model).toBe("spare");
    expect(t.calls()).toEqual([1, 1]);
    expect(t.quota.usedUp).not.toHaveBeenCalled();
  });

  it("skips a model that has no calls left in our own count", async () => {
    const t = setup([], ["b"], "daily_limit");
    expect((await t.run()).model).toBe("spare");
    expect(t.calls()).toEqual([0, 1]);
  });

  it("stops at once when the session has no calls left", async () => {
    const t = setup([apiError(503)], [], "ok", "session_limit");
    await expect(t.run()).rejects.toBeInstanceOf(AiLimitError);
    expect(t.calls()).toEqual([1, 0]);
  });

  it("gives up after both models without leaking contents", async () => {
    const t = setup([apiError(500), apiError(500)], [dailyLimit()]);
    const error = await t.run().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect((error as Error).message).toBe(
      "AI gave no answer (main: HTTP 500, main: HTTP 500, spare: HTTP 429 daily limit)",
    );
    expect((error as Error).cause).toBeUndefined();
    expect(t.calls()).toEqual([2, 1]);
  });
});
