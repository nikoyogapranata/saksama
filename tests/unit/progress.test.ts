import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openProgress, passKey } from "../live/progress";

describe("saved progress of the live test", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "saksama-"));
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  it("is still there in the next run", () => {
    const path = join(folder, "new", "budi.json");
    const key = passKey("model-a", "image");
    expect(openProgress(path).find(key)).toBeUndefined();
    const answer = { file: "01.png", model: "model-a", issues: ["wrong time"], found: [{ a: 1 }] };
    openProgress(path).save(key, answer);
    expect(openProgress(path).find(key)).toMatchObject(answer);
    expect(openProgress(path).find(passKey("model-b", "image"))).toBeUndefined();
  });

  it("uses a new key when any part changes or moves", () => {
    const keys = [passKey("a", "b"), passKey("a", "c"), passKey("ab", ""), passKey("b", "a")];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
