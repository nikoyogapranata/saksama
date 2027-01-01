import { afterEach, describe, expect, it, vi } from "vitest";
import { aiStatus, shouldMockAi } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());
const set = (nodeEnv: string, mode: string) => {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.stubEnv("AI_MODE", mode);
};

describe("choosing the mock model", () => {
  it.each(["", "mock", "LIVE"])("production with AI_MODE=%j fails clearly", (mode) => {
    set("production", mode);
    expect(() => shouldMockAi()).toThrow(/AI_MODE must be "live"/);
    expect(aiStatus()).toBe("AI_MODE must be live");
  });

  it("production with AI_MODE=live uses the real model", () => {
    set("production", "live");
    expect(shouldMockAi()).toBe(false);
  });

  it.each([["", true], ["mock", true], ["live", false]])(
    "development with AI_MODE=%j",
    (mode, mock) => {
      set("development", mode);
      expect(shouldMockAi()).toBe(mock);
    },
  );
});
