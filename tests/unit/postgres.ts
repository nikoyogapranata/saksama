import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const folder = new URL("../../supabase/migrations/", import.meta.url);

/** Runs the real migrations in an in-memory Postgres, so no Supabase is needed. */
export async function migratedPostgres(): Promise<PGlite> {
  const pg = new PGlite();
  // Supabase provides these; a plain Postgres does not.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
  `);
  for (const file of readdirSync(folder).sort()) {
    await pg.exec(readFileSync(new URL(file, folder), "utf8"));
  }
  return pg;
}

/** Calls a function by name as the server role, the way Supabase's `rpc` does. */
export function rpcOn(pg: PGlite) {
  return async (name: string, args: Record<string, unknown>) => {
    const keys = Object.keys(args);
    const list = keys.map((key, i) => `${key} => $${i + 1}`).join(", ");
    return pg.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      const { rows } = await tx.query<{ result: unknown }>(
        `select public.${name}(${list}) as result`,
        keys.map((key) => args[key]),
      );
      return rows[0].result;
    });
  };
}
