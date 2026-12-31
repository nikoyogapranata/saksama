import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

// Runs the real migrations in an in-memory Postgres, so no Supabase is needed.
const read = (name: string) =>
  readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");

let pg: PGlite;
let caseId: string;
let draftId: string;

async function newCase(sessionId: string) {
  const { rows } = await pg.query<{ id: string }>(
    `insert into cases (session_id, scenario, sanctioned_at, deadline_at)
     values ($1, 'budi', now(), now() + interval '14 days') returning id`,
    [sessionId],
  );
  return rows[0].id;
}

beforeAll(async () => {
  pg = new PGlite();
  // Supabase provides these; a plain Postgres does not.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
  `);
  await pg.exec(read("0001_init.sql"));
  await pg.exec(read("0002_storage.sql"));

  const session = await pg.query<{ id: string }>(
    "insert into sessions (token_hash) values ('test') returning id",
  );
  caseId = await newCase(session.rows[0].id);
  const draft = await pg.query<{ id: string }>(
    `insert into drafts (case_id, version, content, hash, created_by)
     values ($1, 1, '{}', 'h', 'agent') returning id`,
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
      pg.query("insert into submissions (case_id, draft_id) values ($1, $2)", [caseId, draftId]);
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
