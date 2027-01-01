import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const root = new URL("../../src/", import.meta.url);
const files = readdirSync(root, { recursive: true, encoding: "utf8" })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => /\.tsx?$/.test(name));
const using = (pattern: RegExp) =>
  files.filter((name) => pattern.test(readFileSync(new URL(name, root), "utf8"))).sort();

it("only the send route can send, and only the approve route can approve", () => {
  expect(using(/\bsendAppeal\b|["']send_appeal["']/)).toEqual(["app/api/cases/[id]/send/route.ts", "lib/store.ts"]);
  expect(using(/\bapproveDraft\b|["']approve_draft["']/)).toEqual(["app/api/cases/[id]/approve/route.ts", "lib/store.ts"]);
});

it("the AI gets no tools at all", () => {
  expect(using(/\btools\s*:|\btool\(/)).toEqual([]);
});
