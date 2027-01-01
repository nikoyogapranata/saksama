import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createCase } from "@/app/api/cases/route";
import { POST as answerCase } from "@/app/api/cases/[id]/answer/route";
import { POST as checkCase } from "@/app/api/cases/[id]/check/route";
import { GET as getImage } from "@/app/api/cases/[id]/evidence/[evidenceId]/image/route";
import { GET as getCase } from "@/app/api/cases/[id]/route";
import { POST as addEvidence } from "@/app/api/cases/[id]/evidence/route";
import { POST as readImage } from "@/app/api/cases/[id]/read/route";
import type { NamedModel } from "@/lib/call-models";
import { CHOICE_PROMPT_VERSION } from "@/lib/choose-step";
import { deleteCaseFiles } from "@/lib/files";
import { MAX_IMAGE_BYTES } from "@/lib/image";
import { mockModel } from "@/lib/mock-model";
import { PROMPT_VERSION } from "@/lib/read-evidence";
import { sampleCase, sampleHash } from "@/lib/samples";
import { apiError, dailyLimit, fakeModel } from "./fake-model";
import { migratedPostgres, rpcOn } from "./postgres";

// The real routes and the real SQL. Only the network is replaced: Supabase's
// client, its file storage, the browser's cookies and the AI model.
const fake = vi.hoisted(() => ({
  rpc: null as unknown,
  files: new Map<string, Uint8Array>(),
  cookies: new Map<string, string>(),
  cookieOptions: null as unknown,
  models: [] as unknown[],
  mock: false,
  saved: [] as unknown[],
  choices: [] as unknown[],
}));
vi.mock("@/data/saved-choices.json", () => ({ default: fake.choices }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      fake.cookies.has(name) ? { name, value: fake.cookies.get(name) } : undefined,
    set: (name: string, value: string, options: unknown) => {
      fake.cookies.set(name, value);
      fake.cookieOptions = options;
    },
  }),
}));
vi.mock("@/lib/db", () => ({
  db: () => ({
    rpc: fake.rpc,
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Uint8Array) => {
          fake.files.set(path, bytes);
          return { error: null };
        },
        download: async (path: string) => {
          const bytes = fake.files.get(path);
          return bytes
            ? { data: new Blob([new Uint8Array(bytes)]), error: null }
            : { data: null, error: new Error("missing") };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) fake.files.delete(path);
          return { error: null };
        },
      }),
    },
  }),
}));
vi.mock("@/lib/ai", () => ({
  appModels: async () => ({ models: fake.models as NamedModel[], mock: fake.mock }),
}));
vi.mock("@/lib/saved-readings", async (original) => ({
  ...(await original<typeof import("@/lib/saved-readings")>()),
  savedReadings: () => fake.saved,
}));

const image = (file: string) => readFileSync(new URL(`../../evidence/budi/${file}`, import.meta.url));
const ORDER = "02-riwayat-pesanan.png";
const PHOTO_07 = "07-foto-gedung.jpg";
const fact = (statement: string) => ({
  facts: [{
    type: "pickup", statement, time: "12.04", orderCode: null, place: null,
    sourceText: null, confidence: "high",
  }],
});
const savedFor = (file: string, change = {}) => ({
  kind: "facts", file, sha256: sampleHash("budi", file), promptVersion: PROMPT_VERSION,
  model: "older-model", readAt: "2027-01-01T12:00:00.000Z", seen: fact("Tersimpan."), ...change,
});

let pg: PGlite;
beforeAll(async () => {
  pg = await migratedPostgres();
  const call = rpcOn(pg);
  fake.rpc = async (name: string, args: Record<string, unknown>) => {
    try {
      // Supabase sends JSON, so dates and IDs come back as plain text.
      return { data: JSON.parse(JSON.stringify((await call(name, args)) ?? null)), error: null };
    } catch (error) {
      return { data: null, error };
    }
  };
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "unused");
  vi.stubEnv("AI_MODEL", "main");
  vi.stubEnv("AI_FALLBACK_MODEL", "spare");
  vi.stubEnv("DAILY_AI_CALL_LIMIT", "450");
});

beforeEach(async () => {
  await pg.exec("delete from sessions; delete from ai_usage");
  fake.cookies = new Map();
  fake.files = new Map([[`samples/${sampleHash("budi", ORDER)}.png`, image(ORDER)]]);
  fake.saved = [];
  fake.mock = false;
  useModels([], []);
});

function useModels(main: unknown[], spare: unknown[]) {
  const models = [fakeModel(...main), fakeModel(...spare)];
  fake.models = [{ name: "main", model: models[0] }, { name: "spare", model: models[1] }];
  return () => models.map((model) => model.doGenerateCalls.length);
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });
const start = async () => (await createCase(post({ scenario: "budi" }))).json();
const read = (id: string, evidenceId: string, reread = false) =>
  readImage(post({ evidenceId, reread }), ctx(id));
const add = (id: string, file: string, bytes: Uint8Array = image(file)) => {
  const body = new FormData();
  body.set("file", new File([new Uint8Array(bytes)], file));
  body.set("kind", "photo");
  body.set("label", "Foto baru");
  return addEvidence(new Request("http://test", { method: "POST", body }), ctx(id));
};
const check = (id: string) => checkCase(post({}), ctx(id));
const answer = (id: string, body: object) => answerCase(post(body), ctx(id));
const picture = (id: string, evidenceId: string) =>
  getImage(new Request("http://test"), { params: Promise.resolve({ id, evidenceId }) });
const addSample = (id: string) =>
  addEvidence(
    new Request("http://test", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sample: true }),
    }),
    ctx(id),
  );
const usage = async () =>
  (await pg.query("select model, call_count from ai_usage order by model")).rows;

describe("starting Budi's case", () => {
  it("creates a private session and points to the shared images", async () => {
    fake.files.clear();
    const response = await createCase(post({ scenario: "budi" }));
    expect(response.status).toBe(201);
    const found = await response.json();
    expect(found).toMatchObject({ reading: true, checked: false, summary: null, rating: null });
    expect(found.evidence).toHaveLength(6);
    expect(fake.files.size).toBe(0);

    const token = fake.cookies.get("saksama_session")!;
    expect(fake.cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    const { rows } = await pg.query<{ token_hash: string }>("select token_hash from sessions");
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toContain(token);
    const stored = await pg.query<{ storage_path: string }>("select storage_path from evidence");
    expect(stored.rows.every(({ storage_path }) => storage_path.startsWith("samples/"))).toBe(true);
  });

  it("keeps the same session for a second case", async () => {
    await start();
    await start();
    expect((await pg.query("select id from sessions")).rows).toHaveLength(1);
  });

  it("refuses an unknown case", async () => {
    expect((await createCase(post({ scenario: "lain" }))).status).toBe(400);
  });
});

describe("another visitor", () => {
  it("gets 404 for opening, reading and adding, and changes nothing", async () => {
    const found = await start();
    const before = await (await getCase(new Request("http://test"), ctx(found.id))).json();
    const owner = fake.cookies;
    const files = fake.files.size;
    const calls = useModels([fact("x")], []);
    const attempts = async () => [
      (await getCase(new Request("http://test"), ctx(found.id))).status,
      (await read(found.id, found.evidence[1].id)).status,
      (await add(found.id, PHOTO_07)).status,
      (await addSample(found.id)).status,
      (await check(found.id)).status,
      (await answer(found.id, { item: "R5", choice: "none" })).status,
      (await picture(found.id, found.evidence[1].id)).status,
    ];
    const allHidden = Array(7).fill(404);

    fake.cookies = new Map();
    expect(await attempts()).toEqual(allHidden); // no session
    await start();
    expect(await attempts()).toEqual(allHidden); // a different session
    expect(calls()).toEqual([0, 0]);
    expect(fake.files.size).toBe(files);

    fake.cookies = owner;
    expect(await (await getCase(new Request("http://test"), ctx(found.id))).json()).toEqual(before);
    await pg.exec("update sessions set expires_at = now()");
    expect(await attempts()).toEqual(allHidden); // expired
  });
});

describe("reading an image", () => {
  it("fails in production without AI_MODE=live, before it claims the image", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const found = await start();
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect((await read(found.id, found.evidence[1].id)).status).toBe(500);
      expect(log).toHaveBeenCalledWith(expect.stringContaining("AI_MODE must be \"live\""));
    } finally {
      vi.stubEnv("NODE_ENV", "test");
      log.mockRestore();
    }
    const { rows } = await pg.query("select 1 from evidence where reading_started_at is not null");
    expect(rows).toEqual([]);
  });

  it("uses a saved reading without calling the AI, and names the model that made it", async () => {
    fake.saved = [savedFor(ORDER)];
    const found = await start();
    const after = await (await read(found.id, found.evidence[1].id)).json();
    expect(after.evidence[1]).toMatchObject({
      readBy: "Dibaca AI sebelumnya (older-model)",
      facts: [{ text: "Tersimpan.", time: "Jam 12.04" }],
    });
    const { rows } = await pg.query(
      `select e.read_at = '2027-01-01T12:00:00Z' as read_at,
         f.occurred_at = (c.order_date + time '12:04') at time zone 'Asia/Jakarta' as occurred_at
       from facts f join evidence e on e.id = f.evidence_id join cases c on c.id = e.case_id`,
    );
    expect(rows).toEqual([{ read_at: true, occurred_at: true }]);
    expect(after.steps[0].summary).toContain("Dibaca AI sebelumnya (older-model)");
    expect(await usage()).toEqual([]);
  });

  it.each([
    ["another prompt version", { promptVersion: "old" }],
    ["another image", { sha256: "c".repeat(64) }],
  ])("reads live when the saved reading is for %s", async (_, change) => {
    fake.saved = [savedFor(ORDER, change)];
    useModels([fact("Langsung.")], []);
    const found = await start();
    const after = await (await read(found.id, found.evidence[1].id)).json();
    expect(after.evidence[1]).toMatchObject({ readBy: "Dibaca AI (main)" });
    expect(await usage()).toEqual([{ model: "main", call_count: 1 }]);
  });

  it("rereads live at most five times, and then keeps the last reading", async () => {
    fake.saved = [savedFor(ORDER)];
    useModels(["Satu.", "Dua.", "Tiga.", "Empat.", "Lima."].map(fact), []);
    const found = await start();
    const order = found.evidence[1].id;
    await read(found.id, order);
    for (let i = 0; i < 5; i++) expect((await read(found.id, order, true)).status).toBe(200);
    const refused = await read(found.id, order, true);
    expect(refused.status).toBe(429);
    expect((await refused.json()).message).toContain("5 kali");
    const after = await (await getCase(new Request("http://test"), ctx(found.id))).json();
    expect(after.evidence[1]).toMatchObject({ readBy: "Dibaca AI (main)", facts: [{ text: "Lima." }] });
    expect(after.steps.at(-1).failed).toBe(true);
  });

  it("reads photo 07 live, even when a saved reading exists", async () => {
    fake.saved = [savedFor(PHOTO_07)];
    useModels([fact("Langsung.")], []);
    const found = await start();
    const added = await (await add(found.id, PHOTO_07)).json();
    const after = await (await read(found.id, added.evidence[6].id)).json();
    expect(after.evidence[6]).toMatchObject({ readBy: "Dibaca AI (main)", label: "Foto baru" });
  });

  it("falls back to a saved reading only when both models fail", async () => {
    fake.saved = [savedFor(PHOTO_07)];
    const calls = useModels([dailyLimit()], [apiError(503)]);
    const found = await start();
    const added = await (await add(found.id, PHOTO_07)).json();
    const after = await (await read(found.id, added.evidence[6].id)).json();
    expect(after.evidence[6]).toMatchObject({ readBy: "Hasil tersimpan (older-model)" });
    expect(calls()).toEqual([1, 1]);
    // Google said "main" is used up, so its count jumps to the limit.
    expect(await usage()).toEqual([
      { model: "main", call_count: 450 }, { model: "spare", call_count: 1 },
    ]);
  });

  it("shows an error when both models fail and nothing is saved, and allows another try", async () => {
    useModels([apiError(503), apiError(503), fact("Akhirnya.")], [apiError(503)]);
    const found = await start();
    const order = found.evidence[1].id;
    expect((await read(found.id, order)).status).toBe(503);
    const after = await (await read(found.id, order)).json();
    expect(after.evidence[1].readBy).toBe("Dibaca AI (main)");
  });

  it("frees the image when the file cannot be loaded", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.files.clear();
    const found = await start();
    expect((await read(found.id, found.evidence[1].id)).status).toBe(500);
    expect((await read(found.id, found.evidence[1].id)).status).toBe(500); // not "busy"
    log.mockRestore();
  });

  it("labels the mock model and does not count it", async () => {
    fake.mock = true;
    fake.models = [{ name: "mock", model: mockModel() }];
    const found = await start();
    const after = await (await read(found.id, found.evidence[1].id)).json();
    expect(after.evidence[1]).toMatchObject({ readBy: "Data tiruan, bukan AI" });
    expect(await usage()).toEqual([]);
  });
});

describe("files", () => {
  it("stores new evidence in the case's own folder", async () => {
    const found = await start();
    expect((await add(found.id, PHOTO_07)).status).toBe(201);
    expect([...fake.files.keys()].filter((path) => path.startsWith(`cases/${found.id}/`))).toHaveLength(1);
  });

  it("refuses a file that is not an image", async () => {
    const found = await start();
    expect((await add(found.id, "x.png", new TextEncoder().encode("hello"))).status).toBe(400);
  });

  it("refuses a file above 4 MB with its own message, and stores nothing", async () => {
    const found = await start();
    const before = fake.files.size;
    const response = await add(found.id, "x.png", new Uint8Array(MAX_IMAGE_BYTES + 1));
    expect(response.status).toBe(413);
    expect((await response.json()).message).toContain("4 MB");
    expect(fake.files.size).toBe(before);
  });

  it("never deletes a shared sample", async () => {
    const before = fake.files.size;
    await expect(deleteCaseFiles(["cases/a/b.png", "samples/a.png"])).rejects.toThrow();
    await expect(deleteCaseFiles(["cases/../samples/a.png"])).rejects.toThrow();
    expect(fake.files.size).toBe(before);
  });
});

describe("checking the case", () => {
  const budi = sampleCase("budi");
  const withMock = () => {
    fake.mock = true;
    fake.models = [{ name: "mock", model: mockModel() }];
  };
  /** Budi's case with images 01 to 06 read by the mock model. */
  async function readCase() {
    withMock();
    for (const { file } of [budi.notice, ...budi.evidence]) {
      fake.files.set(`samples/${sampleHash("budi", file)}${file.slice(-4)}`, image(file));
    }
    const found = await start();
    let view = found;
    for (const { id } of found.evidence) view = await (await read(found.id, id)).json();
    expect(view).toMatchObject({ reading: false, readyToCheck: true });
    return found.id as string;
  }
  const checked = async (id: string) => (await check(id)).json();

  it("goes from Belum jelas to Kuat when photo 07 is added", async () => {
    const id = await readCase();
    const first = await checked(id);
    expect(first.rating).toMatchObject({
      name: "Belum jelas", gaps: [{ reason: "Belum ada foto yang menunjukkan nama gedung." }],
    });
    expect(first.question).toMatchObject({ item: "R5", kind: "evidence" });
    expect(first.question.text).toContain("nama gedung");
    expect(first.steps.slice(-3)).toMatchObject([
      { title: "Mencari aturan" }, { title: "Mencocokkan bukti", decidedBy: null },
      { title: "Memilih langkah berikutnya", decidedBy: "Data tiruan, bukan AI" },
    ]);
    const handover = (view: typeof first) =>
      view.timeline.find((point: { id: string }) => point.id === "handover");
    expect(handover(first)).toMatchObject({
      status: "incomplete", time: null, timeNote: "Foto menunjukkan jam 12.36",
    });

    const added = await (await addSample(id)).json();
    expect(added).toMatchObject({ checked: false, canUseSamplePhoto: false });
    expect((await addSample(id)).status).toBe(409);
    expect((await read(id, added.evidence[6].id)).status).toBe(200);
    const last = await checked(id);
    expect(last).toMatchObject({ checked: true, question: null, rating: { name: "Kuat", gaps: [] } });
    expect(last.rating.meaning).toContain("bukan jaminan");
    // Even now the time on the photo is only what the photo shows.
    expect(handover(last)).toMatchObject({ status: "proven", timeNote: "Foto menunjukkan jam 12.36" });
    expect([...fake.files.keys()].some((path) => path.startsWith("cases/"))).toBe(false);
  });

  it("continues after Saya tidak punya, and states the gap", async () => {
    const id = await readCase();
    await checked(id);
    expect((await answer(id, { item: "R5", choice: "yes" })).status).toBe(400);
    expect((await answer(id, { item: "R4", choice: "none" })).status).toBe(409);
    expect((await answer(id, { item: "R5", choice: "none" })).status).toBe(200);
    const view = await checked(id);
    expect(view).toMatchObject({ question: null, rating: { name: "Belum jelas", gaps: [{}] } });
    expect(view.steps.at(-1)).toMatchObject({ decidedBy: "Dipilih oleh aturan aplikasi" });
  });

  it("uses the app's rule, and says so, when the AI cannot choose", async () => {
    const id = await readCase();
    fake.mock = false;
    useModels([apiError(503), apiError(503)], [dailyLimit()]);
    const view = await checked(id);
    expect(view.question.item).toBe("R5");
    expect(view.steps.at(-1)).toMatchObject({ decidedBy: "Dipilih oleh aturan aplikasi" });
  });

  it("uses the app's rule when this session has no AI calls left", async () => {
    const id = await readCase();
    fake.mock = false;
    const calls = useModels([], []);
    await pg.exec("update sessions set ai_calls = 20");
    const view = await checked(id);
    expect(calls()).toEqual([0, 0]);
    expect(view.question.item).toBe("R5");
    expect(view.steps.at(-1).decidedBy).toBe("Dipilih oleh aturan aplikasi");
  });

  it("uses the captured choice, labelled as saved, when the AI cannot choose", async () => {
    const real = await vi.importActual<{ default: object[] }>("@/data/saved-choices.json");
    // After a prompt change the file is old until the next capture.
    fake.choices.push(...real.default.map((c) => ({ ...c, promptVersion: CHOICE_PROMPT_VERSION })));
    try {
      const id = await readCase();
      fake.mock = false;
      useModels([apiError(503), apiError(503)], [apiError(503)]);
      const view = await checked(id);
      expect(view.question.item).toBe("R5");
      expect(view.steps.at(-1).decidedBy).toMatch(/^Hasil tersimpan, dipilih AI sebelumnya/);
    } finally {
      fake.choices.length = 0;
    }
  });

  it("names the AI only when the AI chose, and pays once for two requests", async () => {
    const id = await readCase();
    fake.mock = false;
    const calls = useModels([{ optionId: "ask:R5", reason: "Nama gedung belum terlihat." }], []);
    const statuses = (await Promise.all([check(id), check(id)])).map(({ status }) => status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect(calls()).toEqual([1, 0]);
    const view = await checked(id); // already checked, so no new call
    expect(view.steps.at(-1)).toMatchObject({
      reason: "Nama gedung belum terlihat.", decidedBy: "Dipilih AI (main)",
    });
    expect(await usage()).toEqual([{ model: "main", call_count: 1 }]);
  });

  it("keeps the question open after a reread", async () => {
    const id = await readCase();
    const { evidence } = await checked(id);
    await read(id, evidence[1].id, true);
    const view = await checked(id);
    expect(view.question.item).toBe("R5");
    expect(view.steps.at(-1).title).toBe("Mencocokkan bukti");
  });

  it("is refused before everything is read", async () => {
    expect((await check((await start()).id)).status).toBe(409);
  });

  it("shows an image only through its own case", async () => {
    const id = await readCase();
    const { evidence } = await (await getCase(new Request("http://test"), ctx(id))).json();
    const response = await picture(id, evidence[1].id);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("private");
    expect((await picture((await start()).id, evidence[1].id)).status).toBe(404);
  });

  it("never sends hashes or file paths to the browser", async () => {
    const text = JSON.stringify(await checked(await readCase()));
    expect(text).not.toMatch(/[0-9a-f]{64}|samples\/|sha256/);
  });
});
