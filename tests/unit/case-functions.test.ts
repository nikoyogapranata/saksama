import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedPostgres, rpcOn } from "./postgres";

let pg: PGlite;
let rpc: ReturnType<typeof rpcOn>;
let owner: string;
let stranger: string;
let caseId: string;

type Case = {
  state: string;
  version: number;
  notice: unknown;
  evidence: { id: string; read_status: string; read_source: string | null; facts: { statement: string }[] }[];
  steps: { step_no: number; status: string }[];
};
const getCase = (session = owner) =>
  rpc("get_case", { p_session_id: session, p_case_id: caseId }) as Promise<Case>;

const start = (evidence: string, session = owner, reread = false) =>
  rpc("start_reading", {
    p_session_id: session, p_case_id: caseId, p_evidence_id: evidence, p_reread: reread,
  }) as Promise<{ result: string }>;

const step = { tool: "read_evidence", summary: "s", reason: "r", duration_ms: 12 };
const save = (evidence: string, session = owner, change = {}) =>
  rpc("save_reading", {
    p_session_id: session, p_case_id: caseId, p_evidence_id: evidence,
    p_source: "live", p_model: "m", p_prompt_version: "1", p_read_at: "2027-01-02T00:00:00Z",
    p_notice: null,
    p_facts: [{
      type: "pickup", statement: "Diambil.", occurred_at: "2027-01-02T12:04:00+07:00",
      order_code: null, place: null, source_text: null, confidence: "high",
    }],
    p_step: step,
    ...change,
  });
const add = (session = owner, id = randomUUID()) =>
  rpc("add_evidence", {
    p_session_id: session, p_case_id: caseId, p_evidence_id: id, p_kind: "photo",
    p_label: "Foto", p_storage_path: `cases/${caseId}/${id}.jpg`, p_sha256: "b".repeat(64),
  });
const fail = (evidence: string, session = owner) =>
  rpc("fail_reading", {
    p_session_id: session, p_case_id: caseId, p_evidence_id: evidence, p_step: step,
  });

beforeAll(async () => {
  pg = await migratedPostgres();
  rpc = rpcOn(pg);
});

beforeEach(async () => {
  owner = (await rpc("create_session", { p_token_hash: randomUUID() })) as string;
  stranger = (await rpc("create_session", { p_token_hash: randomUUID() })) as string;
  caseId = (await rpc("create_case", {
    p_session_id: owner, p_scenario: "budi", p_order_date: "2027-01-02",
    p_sanctioned_at: "2027-01-03T02:00:00Z", p_deadline_at: "2027-01-17T02:00:00Z",
    p_evidence: ["notice", "order"].map((kind) => ({
      kind, label: kind, storage_path: `samples/${kind}.png`, sha256: "a".repeat(64),
    })),
  })) as string;
});

describe("case functions", () => {
  it("moves from baru to memeriksa when every image is read", async () => {
    const [notice, order] = (await getCase()).evidence;
    expect((await getCase()).state).toBe("baru");
    expect((await start(notice.id)).result).toBe("ok");
    expect(await save(notice.id, owner, { p_notice: { orderCode: "X" }, p_facts: [] })).toBe("ok");
    expect((await getCase()).state).toBe("membaca");
    await start(order.id);
    await save(order.id);
    const done = await getCase();
    expect(done).toMatchObject({ state: "memeriksa", notice: { orderCode: "X" } });
    expect(done.evidence[1]).toMatchObject({
      read_status: "read", read_source: "live", facts: [{ statement: "Diambil." }],
    });
    expect(done.steps.map(({ step_no }) => step_no)).toEqual([1, 2]);
  });

  it("lets one request read an image at a time, and replaces facts on a reread", async () => {
    const { id } = (await getCase()).evidence[1];
    await start(id);
    expect((await start(id)).result).toBe("busy");
    await save(id);
    expect((await start(id)).result).toBe("already_read");
    expect((await start(id, owner, true)).result).toBe("ok");
    await save(id);
    expect((await getCase()).evidence[1].facts).toHaveLength(1);
  });

  it("frees the image after a failure and keeps an earlier reading", async () => {
    const { id } = (await getCase()).evidence[1];
    await start(id);
    await fail(id);
    expect((await getCase()).evidence[1].read_status).toBe("failed");
    expect((await start(id)).result).toBe("ok");
    await save(id);
    await start(id, owner, true);
    await fail(id);
    expect((await getCase()).evidence[1]).toMatchObject({ read_status: "read", facts: [{}] });
  });

  it("saves nothing when one part is invalid", async () => {
    const { id } = (await getCase()).evidence[1];
    await start(id);
    await expect(save(id, owner, { p_step: { ...step, tool: null } })).rejects.toThrow();
    expect((await getCase()).evidence[1]).toMatchObject({ read_status: "unread", facts: [] });
  });

  it("hides the case from another session and from an expired one", async () => {
    const { id } = (await getCase()).evidence[1];
    const before = await getCase();
    expect(await getCase(stranger)).toBeNull();
    expect((await start(id, stranger)).result).toBe("not_found");
    expect(await save(id, stranger)).toBe("not_found");
    expect(await fail(id, stranger)).toBe("not_found");
    expect(await add(stranger)).toBe("not_found");
    expect(await getCase()).toEqual(before);
    await pg.query("update sessions set expires_at = now() where id = $1", [owner]);
    expect(await getCase()).toBeNull();
    expect(await add()).toBe("not_found");
  });

  it("does not read evidence through a case it does not belong to", async () => {
    const other = (await getCase()).evidence[1].id;
    caseId = (await rpc("create_case", {
      p_session_id: owner, p_scenario: "budi", p_order_date: "2027-01-02",
      p_sanctioned_at: "2027-01-03T02:00:00Z", p_deadline_at: "2027-01-17T02:00:00Z",
      p_evidence: [],
    })) as string;
    expect((await start(other)).result).toBe("not_found");
    expect(await save(other)).toBe("not_found");
  });

  it("allows 10 added files, and none once the appeal is being written", async () => {
    for (let i = 0; i < 10; i++) expect(await add()).toBe("ok");
    expect(await add()).toBe("too_many");
    await pg.query("update cases set state = 'menulis' where id = $1", [caseId]);
    expect(await add()).toBe("closed");
  });
});
