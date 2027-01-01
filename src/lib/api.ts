import "server-only";
import { z } from "zod";
import { caseView } from "./case-view";
import { appealView } from "./appeal-view";
import type { CheckOutcome } from "./check-case";
import type { WriteOutcome } from "./write-draft";
import type { ReadResult } from "./read-case";
import { SESSION_REREAD_LIMIT } from "./limits";
import { currentSession } from "./session";
import { getAppeal, getCase } from "./store";

const headers = { "Cache-Control": "no-store" };

const problems = {
  bad_request: [400, "Data yang dikirim tidak sesuai."],
  not_found: [404, "Kasus tidak ditemukan."],
  closed: [409, "Kasus ini sudah tidak bisa diubah."],
  busy: [409, "Masih dikerjakan. Tunggu sebentar."],
  too_many: [409, "Paling banyak 10 bukti tambahan."],
  duplicate: [409, "Gambar ini sudah ada di kasusmu."],
  not_ready: [409, "Buktinya belum selesai diperiksa."],
  no_question: [409, "Pertanyaan ini sudah dijawab."],
  unsupported: [422, "Jenis tuduhan ini belum bisa diperiksa."],
  invalid_image: [400, "Berkas ini tidak bisa dipakai. Pakai gambar JPG, PNG, atau WebP."],
  too_large: [413, "Gambar ini terlalu besar. Ukuran paling besar 4 MB."],
  session_limit: [429, "Batas pemakaian AI untuk sesi ini sudah habis."],
  reread_limit: [429, `Baca ulang hanya bisa ${SESSION_REREAD_LIMIT} kali. Hasil sebelumnya tetap dipakai.`],
  ai_unavailable: [503, "AI sedang tidak bisa dipakai. Coba lagi nanti."],
  not_approved: [403, "Kamu belum menyetujui isi surat ini."],
  changed: [409, "Isi surat sudah berubah. Baca lagi sebelum menyetujui."],
  expired: [409, "Batas waktu banding sudah lewat."],
  already_sent: [409, "Banding sudah dikirim, jadi tidak bisa dibatalkan."],
  not_sent: [409, "Banding belum dikirim."],
  draft_failed: [503, "Draf belum berhasil ditulis. Kasusmu tidak berubah. Coba lagi."],
  server_error: [500, "Ada masalah di server. Coba lagi."],
} as const satisfies Record<
  Exclude<ReadResult | CheckOutcome | WriteOutcome, "ok">,
  readonly [number, string]
> &
  Record<string, readonly [number, string]>;

export function problem(code: keyof typeof problems) {
  const [status, message] = problems[code];
  return Response.json({ error: code, message }, { status, headers });
}

export async function caseResponse(sessionId: string, caseId: string, status = 200) {
  const found = await getCase(sessionId, caseId);
  return found ? Response.json(caseView(found), { status, headers }) : problem("not_found");
}

/** The letter and its status, for the pages after the case page. */
export async function appealResponse(sessionId: string, caseId: string) {
  const [found, appeal] = await Promise.all([
    getCase(sessionId, caseId),
    getAppeal(sessionId, caseId),
  ]);
  return found && appeal
    ? Response.json(appealView(found, appeal), { headers })
    : problem("not_found");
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
