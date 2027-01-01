import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import { appealView, type AppealView } from "./appeal-view";
import { currentSession } from "./session";
import { getAppeal, getCase } from "./store";

/** Loads the letter for a page. Another visitor's case is simply not found. */
export async function loadAppeal(params: Promise<{ id: string }>): Promise<AppealView> {
  const id = z.uuid().safeParse((await params).id);
  const sessionId = id.success ? await currentSession() : null;
  if (!id.success || !sessionId) notFound();
  const [found, appeal] = await Promise.all([
    getCase(sessionId, id.data),
    getAppeal(sessionId, id.data),
  ]);
  if (!found || !appeal) notFound();
  return appealView(found, appeal);
}
