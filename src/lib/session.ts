import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createSession, findSession } from "./store";

const COOKIE = "saksama_session";
const DAY_SECONDS = 24 * 60 * 60; // the same as sessions.expires_at

// The token is 256 random bits, so a plain hash is enough. Only the hash is stored.
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The visitor's session ID, or null when there is none or it has expired. */
export async function currentSession(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? findSession(hash(token)) : null;
}

/** Call this only from a route handler, because it may set a cookie. */
export async function currentOrNewSession(): Promise<string> {
  const existing = await currentSession();
  if (existing) return existing;
  const token = randomBytes(32).toString("base64url");
  const id = await createSession(hash(token));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: DAY_SECONDS,
  });
  return id;
}
