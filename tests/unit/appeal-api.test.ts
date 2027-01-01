import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createCase } from "@/app/api/cases/route";
import { POST as advance } from "@/app/api/cases/[id]/advance/route";
import { POST as answer } from "@/app/api/cases/[id]/answer/route";
import { GET as getAppeal } from "@/app/api/cases/[id]/appeal/route";
import { POST as approve } from "@/app/api/cases/[id]/approve/route";
import { POST as cancel } from "@/app/api/cases/[id]/cancel/route";
import { POST as check } from "@/app/api/cases/[id]/check/route";
import { PATCH as edit, POST as write } from "@/app/api/cases/[id]/draft/route";
import { POST as addEvidence } from "@/app/api/cases/[id]/evidence/route";
import { POST as read } from "@/app/api/cases/[id]/read/route";
import { POST as reopen } from "@/app/api/cases/[id]/reopen/route";
import { POST as send } from "@/app/api/cases/[id]/send/route";
import type { AppealView } from "@/lib/appeal-view";
import { DRAFT_PROMPT_VERSION } from "@/lib/draft";
import { mockModel } from "@/lib/mock-model";
import { sampleCase, sampleHash } from "@/lib/samples";
import { apiError, fakeModel } from "./fake-model";
import { migratedPostgres, rpcOn } from "./postgres";

// The real routes and the real SQL, like case-api.test.ts.
const fake = vi.hoisted(() => ({
  rpc: null as unknown,
  files: new Map<string, Uint8Array>(),
  cookies: new Map<string, string>(),
  models: [] as unknown[],
  mock: true,
  drafts: [] as unknown[],
}));
vi.mock("@/data/saved-drafts.json", () => ({ default: fake.drafts }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      fake.cookies.has(name) ? { name, value: fake.cookies.get(name) } : undefined,
    set: (name: string, value: string) => fake.cookies.set(name, value),
  }),
}));
vi.mock("@/lib/db", () => ({
  db: () => ({
    rpc: fake.rpc,
    storage: {
      from: () => ({
        download: async (path: string) => ({
          data: new Blob([new Uint8Array(fake.files.get(path)!)]), error: null,
        }),
      }),
    },
  }),
}));
vi.mock("@/lib/ai", () => ({ appModels: async () => ({ models: fake.models, mock: fake.mock }) }));
vi.mock("@/lib/saved-readings", async (original) => ({
  ...(await original<typeof import("@/lib/saved-readings")>()),
  savedReadings: () => [],
}));

let pg: PGlite;
const budi = sampleCase("budi");
beforeAll(async () => {
  pg = await migratedPostgres();
  const call = rpcOn(pg);
  fake.rpc = async (name: string, args: Record<string, unknown>) => {
    try {
      return { data: JSON.parse(JSON.stringify((await call(name, args)) ?? null)), error: null };
    } catch (error) {
      return { data: null, error };
    }
  };
  for (const { file } of [budi.notice, ...budi.evidence]) {
    fake.files.set(
      `samples/${sampleHash("budi", file)}${file.slice(-4)}`,
      readFileSync(new URL(`../../evidence/budi/${file}`, import.meta.url)),
    );
  }
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "unused");
  vi.stubEnv("AI_MODEL", "main");
  vi.stubEnv("AI_FALLBACK_MODEL", "spare");
  vi.stubEnv("DAILY_AI_CALL_LIMIT", "450");
});
beforeEach(async () => {
  await pg.exec("delete from sessions; delete from ai_usage");
  fake.cookies = new Map();
  fake.mock = true;
  fake.models = [{ name: "mock", model: mockModel() }];
});

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, id: string, body: object = {}) =>
  route(new Request("http://test", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }), {
    params: Promise.resolve({ id }),
  });
const json = async (response: Promise<Response>) => (await response).json();
const view = (id: string): Promise<AppealView> =>
  json(getAppeal(new Request("http://test"), { params: Promise.resolve({ id }) }));
const sql = (id: string, change: string) => pg.query(`update cases set ${change} where id = $1`, [id]);

/** A checked case: with photo 07 it is Kuat, without it Belum jelas. */
async function checkedCase(complete = true): Promise<string> {
  const found = await json(createCase(new Request("http://test", { method: "POST", body: '{"scenario":"budi"}' })));
  const { id } = found;
  for (const e of found.evidence) await call(read, id, { evidenceId: e.id });
  await call(check, id);
  if (complete) {
    const added = await json(call(addEvidence, id, { sample: true }));
    await call(read, id, { evidenceId: added.evidence[6].id });
  } else {
    await call(answer, id, { item: "R5", choice: "none" });
  }
  await call(check, id);
  return id;
}
const shown = async (id: string) => {
  const { draftId, hash } = (await view(id)).letter!;
  return { draftId, hash };
};
async function sentCase(complete = true) {
  const id = await checkedCase(complete);
  await call(write, id);
  const { draftId, hash } = await shown(id);
  await call(approve, id, { draftId, hash });
  expect((await call(send, id, { hash })).status).toBe(200);
  return id;
}
const submissions = async () => (await pg.query("select 1 from submissions")).rows.length;

describe("writing", () => {
  it("links every claim to evidence, and labels the mock model", async () => {
    const id = await checkedCase();
    expect(await view(id)).toMatchObject({ canWrite: true, letter: null });
    expect((await call(write, id)).status).toBe(200);
    const { letter, rating } = await view(id);
    expect(rating?.name).toBe("Kuat");
    expect(letter).toMatchObject({ kind: "appeal", gaps: [], writtenBy: "Data tiruan, bukan AI", edited: false });
    expect(letter!.claims).toHaveLength(6);
    expect(letter!.claims.every(({ evidenceIds }) => evidenceIds.length === 1)).toBe(true);
  });

  it("states the gap when the evidence is incomplete", async () => {
    const id = await checkedCase(false);
    await call(write, id);
    expect((await view(id)).letter!.gaps).toEqual([expect.stringContaining("gedung tujuan")]);
  });

  it("is refused before the check, and pays once for two taps", async () => {
    const found = await json(createCase(new Request("http://test", { method: "POST", body: '{"scenario":"budi"}' })));
    expect((await call(write, found.id)).status).toBe(409);
    const id = await checkedCase();
    const both = await Promise.all([call(write, id), call(write, id)]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it("shows an error when both models fail and nothing is saved, and allows another try", async () => {
    const id = await checkedCase(false);
    fake.mock = false;
    fake.models = [
      { name: "main", model: fakeModel(apiError(503), apiError(503)) },
      { name: "spare", model: fakeModel(apiError(503)) },
    ];
    const response = await call(write, id);
    expect([response.status, (await response.json()).error]).toEqual([503, "draft_failed"]);
    expect(await view(id)).toMatchObject({ canWrite: true, letter: null });
  });

  it("uses a saved draft, and says so, when both models fail on the complete case", async () => {
    fake.drafts.push({
      scenario: "budi", promptVersion: DRAFT_PROMPT_VERSION, model: "older", writtenAt: "2027-01-01T00:00:00Z",
      opening: "Saya mengajukan banding.", request: "Mohon ditinjau kembali.",
      claims: [
        "Saya mengambil makanan jam 12.04.", "Saya sampai di tujuan jam 12.21.", "Saya menelepon 5 kali.",
        "Makanan ada di meja satpam.", "Saya memberi tahu pelanggan.", "Foto menunjukkan Graha Lintang Sembada.",
      ].map((text, i) => ({ text, evidence: [sampleHash("budi", budi.evidence[i].file)] })),
    });
    try {
      const id = await checkedCase();
      await pg.exec("update sessions set ai_calls = 20");
      fake.mock = false;
      fake.models = [{ name: "main", model: fakeModel() }, { name: "spare", model: fakeModel() }];
      expect((await call(write, id)).status).toBe(200);
      const { letter } = await view(id);
      expect(letter!.writtenBy).toBe("Hasil tersimpan, ditulis AI sebelumnya (older)");
      const { rows } = await pg.query<{ summary: string }>("select summary from agent_steps where tool = 'write_draft'");
      expect(rows[0].summary).toContain("Hasil tersimpan");
    } finally {
      fake.drafts.length = 0;
    }
  });

  it("writes an honest explanation for a weak case", async () => {
    const id = await checkedCase();
    await sql(id, "rating = 'lemah'");
    await pg.query(
      `insert into statements (case_id, item_id, question, choice, answer)
       values ($1, 'V1', 'Apakah itu benar?', 'yes', 'Ya, itu benar.')`, [id],
    );
    await call(write, id);
    expect((await view(id)).letter!.kind).toBe("explanation");
  });
});

describe("sending", () => {
  it("returns 403 without an approval", async () => {
    const id = await checkedCase();
    await call(write, id);
    expect((await call(send, id, { hash: (await shown(id)).hash })).status).toBe(403);
    expect(await submissions()).toBe(0);
  });

  it("keeps the exact text that was approved, and sends once", async () => {
    const id = await checkedCase();
    await call(write, id);
    const { draftId, hash } = await shown(id);
    expect((await call(approve, id, { draftId, hash: "a".repeat(64) })).status).toBe(409);
    await call(approve, id, { draftId, hash });
    const both = await Promise.all([call(send, id, { hash }), call(send, id, { hash })]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    expect(await submissions()).toBe(1);
    const [first, second] = await Promise.all(both.map((r) => r.json()));
    expect(first.submission).toEqual(second.submission);
    const { rows } = await pg.query<{ body: string }>("select body from drafts where id = $1", [draftId]);
    expect(first.submission.text).toBe(rows[0].body);
  });

  it("is blocked when the letter changed after the approval", async () => {
    const id = await checkedCase();
    await call(write, id);
    const { letter } = await view(id);
    const { draftId, hash } = letter!;
    await call(approve, id, { draftId, hash });
    const body = {
      draftId, opening: letter!.opening.text, claims: letter!.claims.map(({ text }) => text),
      request: letter!.request.text, addition: "Saya menunggu di lobi.",
    };
    const edited: AppealView = await json(call(edit, id, body));
    expect(edited.letter!.claims.at(-1)).toMatchObject({ own: true, evidenceIds: [] });
    expect((await call(send, id, { hash })).status).toBe(403);
    expect((await call(send, id, { hash: edited.letter!.hash })).status).toBe(403);
    expect((await call(edit, id, body)).status).toBe(409); // an old tab
    expect(await submissions()).toBe(0);
  });

  it("is refused after the deadline", async () => {
    const id = await checkedCase();
    await call(write, id);
    const { draftId, hash } = await shown(id);
    await call(approve, id, { draftId, hash });
    await sql(id, "deadline_at = now() - interval '1 second'");
    const response = await call(send, id, { hash });
    expect([response.status, (await response.json()).error]).toEqual([409, "expired"]);
    expect(await submissions()).toBe(0);
  });

  it("gives another visitor 404 everywhere, and changes nothing", async () => {
    const id = await checkedCase();
    await call(write, id);
    const { draftId, hash } = await shown(id);
    const owner = fake.cookies;
    fake.cookies = new Map();
    await json(createCase(new Request("http://test", { method: "POST", body: '{"scenario":"budi"}' })));
    const attempts: [Route, object][] = [
      [approve, { draftId, hash }], [send, { hash }], [write, {}], [cancel, {}], [reopen, {}],
      [advance, { from: "sent" }], [getAppeal as Route, {}],
      [edit, { draftId, opening: "a", claims: [], request: "b" }],
    ];
    for (const [route, body] of attempts) expect((await call(route, id, body)).status).toBe(404);
    fake.cookies = owner;
    expect(await shown(id)).toEqual({ draftId, hash });
  });

  it("refuses a body with anything extra", async () => {
    const id = await checkedCase();
    expect((await call(send, id, { hash: "a".repeat(64), force: true })).status).toBe(400);
    expect((await call(approve, id, { draftId: randomUUID() })).status).toBe(400);
  });
});

describe("leaving the letter", () => {
  it("cancelling sends nothing and closes the case", async () => {
    const id = await checkedCase();
    await call(write, id);
    const { hash } = await shown(id);
    expect(await json(call(cancel, id))).toMatchObject({ stage: "cancelled", letter: null, submission: null });
    expect((await call(send, id, { hash })).status).toBe(409);
    expect((await call(write, id)).status).toBe(409);
  });

  it("going back allows more evidence and a new letter", async () => {
    const id = await checkedCase(false);
    await call(write, id);
    expect(await json(call(reopen, id))).toMatchObject({ stage: "open", letter: null });
    const added = await json(call(addEvidence, id, { sample: true }));
    await call(read, id, { evidenceId: added.evidence[6].id });
    await call(check, id);
    await call(write, id);
    expect(await view(id)).toMatchObject({ rating: { name: "Kuat" }, letter: { gaps: [] } });
  });
});

describe("the simulated reply", () => {
  it("moves one step per tap, and accepts a complete case", async () => {
    const id = await sentCase();
    const two = await Promise.all([call(advance, id, { from: "sent" }), call(advance, id, { from: "sent" })]);
    expect(two.map(({ status }) => status)).toEqual([200, 200]);
    expect((await view(id)).submission).toMatchObject({ stage: "reviewing", reply: null });
    await call(advance, id, { from: "reviewing" });
    expect((await view(id)).submission).toMatchObject({ stage: "answered", reply: { accepted: true, rule: "ON-04" } });
  });

  it("rejects an incomplete case and names what is missing", async () => {
    const id = await sentCase(false);
    await call(advance, id, { from: "sent" });
    await call(advance, id, { from: "reviewing" });
    expect((await view(id)).submission!.reply).toMatchObject({
      accepted: false, missing: [expect.stringContaining("gedung tujuan")],
    });
  });

  it("does not answer a letter that was never sent", async () => {
    expect((await call(advance, await checkedCase(), { from: "sent" })).status).toBe(409);
  });
});
