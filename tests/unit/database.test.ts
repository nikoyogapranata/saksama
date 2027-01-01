import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES } from "@/lib/image";
import { migratedPostgres, rpcOn } from "./postgres";

let pg: PGlite;
let caseId: string;
let draftId: string;

async function newCase(sessionId: string) {
  const { rows } = await pg.query<{ id: string }>(
    `insert into cases (session_id, scenario, order_date, sanctioned_at, deadline_at)
     values ($1, 'budi', current_date, now(), now() + interval '14 days') returning id`,
    [sessionId],
  );
  return rows[0].id;
}

beforeAll(async () => {
  pg = await migratedPostgres();

  const session = await pg.query<{ id: string }>(
    "insert into sessions (token_hash) values ('test') returning id",
  );
  caseId = await newCase(session.rows[0].id);
  const draft = await pg.query<{ id: string }>(
    `insert into drafts (case_id, version, content, body, hash, created_by)
     values ($1, 1, '{}', 'x', encode(sha256('x'), 'hex'), 'agent') returning id`,
    [caseId],
  );
  draftId = draft.rows[0].id;
});

describe("database rules", () => {
  it("turns on row level security for every table", async () => {
    const { rows } = await pg.query(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("blocks the public role from reading cases", async () => {
    await pg.exec("set role anon");
    try {
      await expect(pg.query("select * from cases")).rejects.toThrow(/permission denied/);
    } finally {
      await pg.exec("reset role");
    }
  });

  it("gives the storage bucket the same size limit as the app", async () => {
    const { rows } = await pg.query("select file_size_limit::int as size from storage.buckets");
    expect(rows).toEqual([{ size: MAX_IMAGE_BYTES }]);
  });

  it("lets only the server call the functions", async () => {
    const { rows } = await pg.query(
      `select p.proname from pg_proc p, unnest(array['anon', 'authenticated']) r (name)
       where p.pronamespace = 'public'::regnamespace
         and has_function_privilege(r.name, p.oid, 'execute')`,
    );
    expect(rows).toEqual([]);
  });

  it("refuses a file path outside samples/ and the case's own folder", async () => {
    const add = (path: string) =>
      pg.query(
        `insert into evidence (case_id, position, kind, label, storage_path, sha256)
         values ($1, 1, 'photo', 'x', $2, repeat('a', 64))`,
        [caseId, path],
      );
    await expect(add(`cases/${draftId}/a.png`)).rejects.toThrow(/storage_path/);
    await expect(add("other/a.png")).rejects.toThrow(/storage_path/);
  });

  it("cannot approve a draft from another case", async () => {
    const { rows } = await pg.query<{ session_id: string }>(
      "select session_id from cases where id = $1", [caseId]);
    const otherCase = await newCase(rows[0].session_id);
    await expect(
      pg.query("insert into approvals (case_id, draft_id, draft_hash) values ($1, $2, 'h')",
        [otherCase, draftId]),
    ).rejects.toThrow(/foreign key/);
  });

  it("cannot send the same case twice", async () => {
    const send = () =>
      pg.query(
        `insert into submissions (case_id, draft_id, sent_text, sent_hash, rating)
         values ($1, $2, 'x', encode(sha256('x'), 'hex'), 'kuat')`,
        [caseId, draftId],
      );
    await send();
    await expect(send()).rejects.toThrow(/unique/);
  });

  it("deletes everything when a session is deleted", async () => {
    await pg.query("delete from sessions");
    const { rows } = await pg.query<{ n: number }>(
      `select ((select count(*) from cases) + (select count(*) from drafts)
        + (select count(*) from submissions))::int as n`);
    expect(rows[0].n).toBe(0);
  });
});

describe("AI call limits", () => {
  const daily = 3;
  const newSession = async () =>
    (await pg.query<{ id: string }>(
      "insert into sessions (token_hash) values (gen_random_uuid()) returning id",
    )).rows[0].id;
  const reserve = (session: string, model: string, reread = false, limit = daily) =>
    rpcOn(pg)("reserve_ai_call", {
      p_session_id: session, p_model: model, p_is_reread: reread,
      p_session_limit: 4, p_reread_limit: 2, p_daily_limit: limit,
    });

  it("counts each model on its own and refuses above the daily limit", async () => {
    const [a, b] = [await newSession(), await newSession()];
    const results = [];
    for (const session of [a, b, a, b]) results.push(await reserve(session, "day-a"));
    expect(results).toEqual(["ok", "ok", "ok", "daily_limit"]);
    expect(await reserve(b, "day-b")).toBe("ok");
    // The refused call was not counted for session b.
    const { rows } = await pg.query("select ai_calls from sessions where id = $1", [b]);
    expect(rows).toEqual([{ ai_calls: 2 }]);
  });

  it("limits calls and rereads per session", async () => {
    const session = await newSession();
    const call = (reread: boolean) => reserve(session, "session-a", reread, 100);
    expect([await call(true), await call(true), await call(true)]).toEqual(["ok", "ok", "reread_limit"]);
    expect([await call(false), await call(false), await call(false)]).toEqual(["ok", "ok", "session_limit"]);
  });

  it("refuses an expired session", async () => {
    const session = await newSession();
    await pg.query("update sessions set expires_at = now() where id = $1", [session]);
    expect(await reserve(session, "expired")).toBe("no_session");
  });

  it("stops a model that Google says is used up", async () => {
    await rpcOn(pg)("mark_model_used_up", { p_model: "gone", p_daily_limit: daily });
    expect(await reserve(await newSession(), "gone")).toBe("daily_limit");
  });

  it("uses the Pacific date for the day", async () => {
    const { rows } = await pg.query<{ same: boolean }>(
      `select public.ai_usage_day() = (now() at time zone 'America/Los_Angeles')::date
         and ('2027-01-02T07:59Z'::timestamptz at time zone 'America/Los_Angeles')::date = '2027-01-01'
         and ('2027-01-02T08:00Z'::timestamptz at time zone 'America/Los_Angeles')::date = '2027-01-02' as same`,
    );
    expect(rows[0].same).toBe(true);
  });
});
