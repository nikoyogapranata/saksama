import { createHash, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedPostgres, rpcOn } from "./postgres";

let pg: PGlite;
let rpc: ReturnType<typeof rpcOn>;
let owner: string;
let stranger: string;
let caseId: string;

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const step = { tool: "t", summary: "s", reason: "r", duration_ms: 1 };
const call = (name: string, args: object = {}, session = owner) =>
  rpc(name, { p_session_id: session, p_case_id: caseId, ...args });
type Appeal = {
  draft: { id: string; version: number; body: string; created_by: string } | null;
  submission: { sent_text: string; stage: string; rating: string; reply: unknown } | null;
};
const appeal = () => call("get_appeal") as Promise<Appeal>;
const state = async () =>
  (await pg.query<{ state: string }>("select state from cases where id = $1", [caseId])).rows[0].state;
const sql = (change: string) => pg.query(`update cases set ${change} where id = $1`, [caseId]);
const save = (body: string, version = 1) =>
  call("save_draft", { p_version: version, p_content: {}, p_body: body, p_hash: sha(body), p_step: step });
const approve = async (body: string, session = owner) =>
  call("approve_draft", { p_draft_id: (await appeal()).draft?.id ?? randomUUID(), p_hash: sha(body) }, session);
const send = (body: string, session = owner) =>
  call("send_appeal", { p_hash: sha(body), p_step: step }, session);
const edit = async (body: string, draftId?: string) =>
  call("edit_draft", {
    p_draft_id: draftId ?? (await appeal()).draft!.id, p_content: {}, p_body: body, p_hash: sha(body),
    p_statements: [{ id: randomUUID(), text: body }], p_step: step,
  });
const count = async (table: string) =>
  (await pg.query(`select 1 from ${table} where case_id = $1`, [caseId])).rows.length;

beforeAll(async () => {
  pg = await migratedPostgres();
  rpc = rpcOn(pg);
});
beforeEach(async () => {
  owner = (await rpc("create_session", { p_token_hash: randomUUID() })) as string;
  stranger = (await rpc("create_session", { p_token_hash: randomUUID() })) as string;
  const { rows } = await pg.query<{ id: string }>(
    `insert into cases (session_id, scenario, state, order_date, sanctioned_at, deadline_at,
       rating, checked_version)
     values ($1, 'budi', 'memeriksa', current_date, now(), now() + interval '14 days', 'kuat', 1)
     returning id`,
    [owner],
  );
  caseId = rows[0].id;
});
const written = async (body = "Surat A") => {
  await call("start_writing");
  expect(await save(body)).toBe("ok");
};

describe("writing", () => {
  it("starts once, and only for a checked case without an open question", async () => {
    await sql("checked_version = null");
    expect(await call("start_writing")).toEqual({ result: "not_ready" });
    await sql(`checked_version = 1, open_question = '{"item":"R5"}'`);
    expect(await call("start_writing")).toEqual({ result: "not_ready" });
    await sql("open_question = null");
    expect(await call("start_writing")).toEqual({ result: "ok", version: 1 });
    expect(await call("start_writing")).toEqual({ result: "busy" });
    await call("cancel_writing");
    expect(await state()).toBe("memeriksa");
    await written();
    expect(await call("start_writing")).toEqual({ result: "already_written" });
  });

  it("refuses a hash that does not belong to the text", async () => {
    await call("start_writing");
    await expect(
      call("save_draft", { p_version: 1, p_content: {}, p_body: "a", p_hash: sha("b"), p_step: step }),
    ).rejects.toThrow(/hash_matches_body/);
  });

  it("does not save a draft nobody is waiting for", async () => {
    expect(await save("x")).toBe("stale");
  });
});

describe("approving and sending", () => {
  it("sends the approved text once, and keeps exactly that text", async () => {
    await written();
    expect(await send("Surat A")).toBe("not_approved");
    expect(await approve("Surat B")).toBe("changed");
    expect(await approve("Surat A")).toBe("ok");
    expect(await send("Surat A")).toBe("ok");
    expect(await send("Surat A")).toBe("ok");
    expect(await count("submissions")).toBe(1);
    expect((await appeal()).submission).toMatchObject({
      sent_text: "Surat A", stage: "sent", rating: "kuat", reply: null,
    });
    expect(await state()).toBe("terkirim");
    expect(await edit("Surat B")).toBe("closed");
    expect(await call("reopen_case")).toBe("closed");
    expect(await call("cancel_case")).toBe("already_sent");
  });

  it("an edit cancels the approval, even when the text is changed back", async () => {
    await written();
    await approve("Surat A");
    expect(await edit("Surat B")).toBe("ok");
    expect(await send("Surat A")).toBe("not_approved");
    expect(await send("Surat B")).toBe("not_approved");
    await edit("Surat A");
    expect(await send("Surat A")).toBe("not_approved");
    expect(await count("submissions")).toBe(0);
    expect((await appeal()).draft).toMatchObject({ version: 3, created_by: "driver" });
  });

  it("refuses when the screen shows another text than the approved one", async () => {
    await written();
    await approve("Surat A");
    expect(await send("Surat B")).toBe("changed");
  });

  it("refuses an edit of an older draft", async () => {
    await written();
    const old = (await appeal()).draft!.id;
    await edit("Surat B");
    expect(await edit("Surat C", old)).toBe("stale");
  });

  it("refuses after the deadline, also with an earlier approval", async () => {
    await written();
    await approve("Surat A");
    await sql("deadline_at = now() - interval '1 second'");
    expect(await send("Surat A")).toBe("expired");
    expect(await approve("Surat A")).toBe("expired");
    expect(await count("submissions")).toBe(0);
  });

  it("going back throws away the draft and the approval", async () => {
    await written();
    await approve("Surat A");
    expect(await call("reopen_case")).toBe("ok");
    expect((await appeal()).draft).toBeNull();
    expect(await send("Surat A")).toBe("not_approved");
    expect(await call("lock_case")).toBe("ok"); // evidence can be added again
  });

  it("cancelling sends nothing and cannot be undone by an old approval", async () => {
    await written();
    await approve("Surat A");
    expect(await call("cancel_case")).toBe("ok");
    expect(await send("Surat A")).toBe("closed");
    expect(await count("submissions")).toBe(0);
  });

  it("gives nothing to another session", async () => {
    await written();
    await approve("Surat A");
    expect(await call("get_appeal", {}, stranger)).toBeNull();
    expect(await approve("Surat A", stranger)).toBe("not_found");
    expect(await send("Surat A", stranger)).toBe("not_found");
    expect(await call("cancel_case", {}, stranger)).toBe("not_found");
    expect(await call("reopen_case", {}, stranger)).toBe("not_found");
    expect(await call("start_writing", {}, stranger)).toEqual({ result: "not_found" });
    expect(await call("advance_simulation", { p_from: "sent", p_reply: {} }, stranger)).toBe("not_found");
    await call("cancel_writing", {}, stranger);
    expect(await send("Surat A")).toBe("ok");
  });
});

it("a sent case is deleted completely with its session", async () => {
  await written();
  await edit("Surat B");
  await approve("Surat B");
  await send("Surat B");
  await pg.query("delete from sessions where id = $1", [owner]);
  for (const table of ["drafts", "approvals", "submissions", "statements", "agent_steps"]) {
    expect(await count(table), table).toBe(0);
  }
});

describe("simulation", () => {
  it("moves one step per tap, and answers once", async () => {
    const advance = (from: string, reply: object = { text: "a" }) =>
      call("advance_simulation", { p_from: from, p_reply: reply });
    expect(await advance("sent")).toBe("not_sent");
    await written();
    await approve("Surat A");
    await send("Surat A");
    await advance("sent");
    await advance("sent"); // a double tap
    expect((await appeal()).submission).toMatchObject({ stage: "reviewing", reply: null });
    await advance("reviewing");
    await advance("reviewing", { text: "b" });
    expect((await appeal()).submission).toMatchObject({ stage: "answered", reply: { text: "a" } });
    expect(await state()).toBe("dijawab");
  });
});
