import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";

const progressSchema = z.record(
  z.string(),
  z.object({
    file: z.string(),
    model: z.string(),
    passedAt: z.string().optional(), // written by the first version of this file
    savedAt: z.string().optional(),
    issues: z.array(z.string()).default([]),
    found: z.unknown().optional(),
  }),
);

/** Changes when anything that could change the result changes. */
export function passKey(...parts: (string | Uint8Array)[]): string {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(createHash("sha256").update(part).digest());
  return hash.digest("hex");
}

/** Remembers the answers so far, so a later run can continue, even on another day. */
export function openProgress(path: string) {
  const answers = existsSync(path)
    ? progressSchema.parse(JSON.parse(readFileSync(path, "utf8")))
    : {};
  return {
    find: (key: string) => answers[key],
    save(key: string, answer: { file: string; model: string; issues: string[]; found: unknown }) {
      answers[key] = { ...answer, savedAt: new Date().toISOString() };
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(answers, null, 2));
    },
  };
}
