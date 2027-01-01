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
  steps: { step_no: number; status: string; decided_by: string | null }[];
  checked: boolean;
  rating: string | null;
  asked_items: string[];
  open_question: { item: string } | null;
  checks: { item: string; result: string }[];
  statements: { item: string; choice: string }[];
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
const randomHash = () => (randomUUID() + randomUUID()).replaceAll("-", "");
const add = (session = owner, id = randomUUID(), sha256 = randomHash()) =>
  rpc("add_evidence", {
    p_session_id: session, p_case_id: caseId, p_evidence_id: id, p_kind: "photo",
    p_label: "Foto", p_storage_path: `cases/${caseId}/${id}.jpg`, p_sha256: sha256,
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
      kind, label: kind, storage_path: `samples/${kind}.png`, sha256: randomHash(),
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

describe("check functions", () => {
  const startCheck = (session = owner) =>
    rpc("start_check", { p_session_id: session, p_case_id: caseId }) as Promise<{
      result: string;
      version: number;
    }>;
  const ask = (item: string, kind = "evidence") => ({ item, kind, evidence_count: 2 });
  const saveCheck = (version: number, question: object | null, session = owner) =>
    rpc("save_check", {
      p_session_id: session, p_case_id: caseId, p_version: version,
      p_rule_code: "ON-05", p_rating: "belum_jelas",
      p_checks: [{ item: "R1", result: "missing", reason: "r", evidence_ids: [] }],
      p_question: question,
      p_steps: [{ ...step, status: "done" }, { ...step, status: "waiting", decided_by: "rule" }],
    });
  const answer = (item: string, session = owner) =>
    rpc("answer_question", {
      p_session_id: session, p_case_id: caseId, p_item: item, p_question: "Punya?",
      p_choice: "none", p_answer: "Saya tidak punya", p_step: step,
    });
  const readAll = async () => {
    for (const { id } of (await getCase()).evidence) {
      await start(id);
      await save(id, owner, { p_notice: { orderCode: "X" } });
    }
  };

  it("checks only after everything is read, and one request at a time", async () => {
    expect((await startCheck()).result).toBe("not_ready");
    await readAll();
    const { result, version } = await startCheck();
    expect(result).toBe("ok");
    expect((await startCheck()).result).toBe("busy");
    await rpc("cancel_check", { p_session_id: owner, p_case_id: caseId });
    expect((await startCheck()).result).toBe("ok");
    expect(await saveCheck(version, ask("R1"))).toBe("ok");
    expect((await startCheck()).result).toBe("already_checked");
    expect(await getCase()).toMatchObject({
      state: "menunggu_bukti", checked: true, rating: "belum_jelas", asked_items: ["R1"],
      open_question: { item: "R1" }, checks: [{ item: "R1", result: "missing" }],
    });
    expect((await getCase()).steps.at(-1)).toMatchObject({ status: "waiting", decided_by: "rule" });
  });

  it("refuses a result for a case that changed meanwhile", async () => {
    await readAll();
    const { version } = await startCheck();
    await add();
    expect(await saveCheck(version, null)).toBe("stale");
    expect(await getCase()).toMatchObject({ checked: false, checks: [] });
    expect((await startCheck()).result).toBe("ok");
  });

  it("keeps an open question open, but never asks a closed one again", async () => {
    await readAll();
    await saveCheck((await startCheck()).version, ask("R1"));
    await add();
    await saveCheck((await startCheck()).version, ask("R1"));
    expect((await getCase()).asked_items).toEqual(["R1"]);
    expect(await answer("R2")).toBe("no_question");
    expect(await answer("R1")).toBe("ok");
    expect(await answer("R1")).toBe("no_question");
    expect(await getCase()).toMatchObject({
      state: "memeriksa", checked: false, open_question: null,
      statements: [{ item: "R1", choice: "none" }],
    });
    const { version } = await startCheck();
    await expect(saveCheck(version, ask("R1"))).rejects.toThrow(/already asked/);
  });

  it("allows at most three questions", async () => {
    await readAll();
    for (const item of ["R1", "R2", "R3"]) {
      await saveCheck((await startCheck()).version, ask(item, "explanation"));
      expect((await getCase()).state).toBe("menunggu_penjelasan");
      await answer(item);
    }
    const { version } = await startCheck();
    await expect(saveCheck(version, ask("R4"))).rejects.toThrow(/asked_items/);
  });

  it("gives nothing to another session", async () => {
    await readAll();
    const { id } = (await getCase()).evidence[0];
    const file = (session: string) =>
      rpc("get_evidence_file", { p_session_id: session, p_case_id: caseId, p_evidence_id: id });
    expect(await file(owner)).toBe("samples/notice.png");
    expect(await file(stranger)).toBeNull();
    expect((await startCheck(stranger)).result).toBe("not_found");
    const { version } = await startCheck();
    await rpc("cancel_check", { p_session_id: stranger, p_case_id: caseId });
    expect((await startCheck()).result).toBe("busy"); // a stranger cannot free the claim
    expect(await saveCheck(version, null, stranger)).toBe("not_found");
    await saveCheck(version, ask("R1"));
    expect(await answer("R1", stranger)).toBe("not_found");
  });

  it("refuses the same image twice in one case", async () => {
    const hash = randomHash();
    expect(await add(owner, randomUUID(), hash)).toBe("ok");
    expect(await add(owner, randomUUID(), hash)).toBe("duplicate");
  });
});
