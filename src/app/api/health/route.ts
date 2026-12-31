import { db } from "@/lib/db";
import { isAiConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Says only whether each part is ready. Never returns keys or error details. */
export async function GET() {
  let database = false;
  try {
    const { error } = await db().from("sessions").select("id").limit(1);
    database = !error;
  } catch {
    database = false;
  }

  const ai = isAiConfigured();
  return Response.json(
    { database: database ? "ok" : "not ready", ai: ai ? "configured" : "not configured" },
    { status: database && ai ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
