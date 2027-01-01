import "server-only";
import { createClient } from "@supabase/supabase-js";
import { databaseEnv } from "./env";

/**
 * Use this only in store.ts, where every function takes the visitor's session.
 * Server-only client. The secret key bypasses row level security, so every
 * query that touches a case must also filter by the visitor's session.
 */
export function db() {
  const env = databaseEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
