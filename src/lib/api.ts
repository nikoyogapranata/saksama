import "server-only";
import { z } from "zod";
import { sourceLabel, type ReadResult } from "./read-case";
import { currentSession } from "./session";
import { getCase, type StoredCase } from "./store";

const headers = { "Cache-Control": "no-store" };

const problems = {
  bad_request: [400, "Data yang dikirim tidak sesuai."],
  not_found: [404, "Kasus tidak ditemukan."],
  closed: [409, "Bukti di kasus ini sudah tidak bisa diubah."],
  busy: [409, "Gambar ini sedang dibaca. Tunggu sebentar."],
  too_many: [409, "Paling banyak 10 bukti tambahan."],
  invalid_image: [400, "Berkas ini tidak bisa dipakai. Pakai gambar JPG, PNG, atau WebP."],
  too_large: [413, "Gambar ini terlalu besar. Ukuran paling besar 4 MB."],
  session_limit: [429, "Batas pemakaian AI untuk sesi ini sudah habis."],
  reread_limit: [429, "Baca ulang hanya bisa dua kali. Hasil sebelumnya tetap dipakai."],
  ai_unavailable: [503, "AI sedang tidak bisa dipakai. Coba lagi nanti."],
  server_error: [500, "Ada masalah di server. Coba lagi."],
} as const satisfies Record<Exclude<ReadResult, "ok"> | string, readonly [number, string]>;

export function problem(code: keyof typeof problems) {
  const [status, message] = problems[code];
  return Response.json({ error: code, message }, { status, headers });
}

function publicCase({ evidence, ...rest }: StoredCase) {
  return {
    ...rest,
    evidence: evidence.map((item) => ({ ...item, read_label: sourceLabel(item.read_source) })),
  };
}

export async function caseResponse(sessionId: string, caseId: string, status = 200) {
  const found = await getCase(sessionId, caseId);
  return found ? Response.json(publicCase(found), { status, headers }) : problem("not_found");
}

/** Another visitor's case, a wrong ID and a missing session all look the same: 404. */
export async function visitorCase(params: Promise<{ id: string }>) {
  const caseId = z.uuid().safeParse((await params).id);
  if (!caseId.success) return null;
  const sessionId = await currentSession();
  return sessionId && { sessionId, caseId: caseId.data };
}

/** Error details can hold evidence contents, so the log gets only the message we wrote. */
export async function guarded(name: string, handle: () => Promise<Response>) {
  try {
    return await handle();
  } catch (error) {
    const safe = error instanceof Error && !(error instanceof z.ZodError);
    console.error(`${name} failed: ${safe ? error.message : "invalid data"}`);
    return problem("server_error");
  }
}
