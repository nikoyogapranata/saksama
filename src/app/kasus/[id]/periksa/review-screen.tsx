"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppealView } from "@/lib/appeal-view";
import { send, sendPatiently, type ApiAnswer } from "../../../case-client";
import { StartCase } from "../../../start-case";
import { CancelCase } from "../cancel-case";
import { Confirm } from "../confirm";
import { PageHeader, Panel, primaryButton, Problem, Rating, secondaryButton } from "../sections";
import { EditLetter } from "./edit-letter";
import { LetterText } from "./letter";

type Busy = "writing" | "saving" | "sending" | "leaving";
const busyText: Record<Busy, [string, string]> = {
  writing: [
    "Menulis draf…",
    "AI menulis dari buktimu. Setelah itu, aplikasi memeriksa sumber setiap bagian.",
  ],
  saving: ["Menyimpan perubahan…", "Tunggu sebentar."],
  sending: ["Mengirim…", "Jangan tutup halaman ini."],
  leaving: ["Membuka kasus…", "Tunggu sebentar."],
};

export function ReviewScreen({ initial }: { initial: AppealView }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState<Busy | null>(
    initial.canWrite || initial.writing ? "writing" : null,
  );
  const [slow, setSlow] = useState(false);
  const [problem, setProblem] = useState<{ error: string; message: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const working = useRef(false);
  const page = `/kasus/${initial.caseId}`;
  const api = `/api/cases/${initial.caseId}`;

  /** One action at a time, so a double tap does nothing. Returns null when it failed. */
  const run = useCallback(
    async (kind: Busy, action: () => Promise<ApiAnswer<AppealView>>) => {
      if (working.current) return null;
      working.current = true;
      setBusy(kind);
      setSlow(false);
      setProblem(null);
      const timer = setTimeout(() => setSlow(true), 15_000);
      const answer = await action();
      clearTimeout(timer);
      working.current = false;
      if (!answer.ok) setProblem({ error: answer.error, message: answer.message });
      // After a failure, show what the server really has.
      const fresh = answer.ok ? answer : await send<AppealView>(`${api}/appeal`);
      if (fresh.ok) {
        setView(fresh.view);
        // The answer can get lost after the letter was sent.
        if (fresh.view.submission) {
          router.push(`${page}/status`);
          return fresh.view; // stays busy until the next page opens
        }
      }
      if (answer.ok && kind === "leaving") return answer.view; // busy until the case opens
      setBusy(null);
      return answer.ok ? answer.view : null;
    },
    [api, page, router],
  );

  const write = useCallback(
    () => run("writing", () => sendPatiently<AppealView>(`${api}/draft`, {})),
    [run, api],
  );
  useEffect(() => {
    if (initial.canWrite || initial.writing) void Promise.resolve().then(write);
  }, [initial, write]);

  const { letter, rating } = view;
  const incomplete = rating?.value === "belum_jelas";

  async function approveAndSend() {
    setConfirming(false);
    if (!letter) return;
    const { draftId, hash } = letter;
    await run("sending", async () => {
      const approved = await send<AppealView>(`${api}/approve`, { draftId, hash });
      return approved.ok ? send<AppealView>(`${api}/send`, { hash }) : approved;
    });
  }
  async function backToCase() {
    const done = await run("leaving", () => send<AppealView>(`${api}/reopen`, {}));
    if (done) router.push(page);
  }

  if (view.stage === "cancelled") {
    return (
      <main className="mx-auto min-h-dvh max-w-md bg-kabut">
        <PageHeader title="Dibatalkan" />
        <div className="space-y-6 px-6 py-8">
          <Panel>
            <h2 className="text-xl font-bold">Tidak ada yang dikirim</h2>
            <p className="mt-2 text-lg">Kesempatan bandingmu belum terpakai.</p>
            <p className="mt-2">Batas banding: {view.deadline}.</p>
          </Panel>
          <StartCase label="Ulangi demo" />
        </div>
      </main>
    );
  }

  const missing = letter && incomplete && (
    <ul className="mt-3 list-disc space-y-1 pl-5">
      {rating.gaps.map((gap) => (
        <li key={gap.name}>
          <span className="font-bold">{gap.name}.</span> {gap.reason}
        </li>
      ))}
    </ul>
  );

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-kabut">
      <PageHeader title={letter?.kind === "explanation" ? "Periksa penjelasan" : "Periksa banding"} />
      <div className="space-y-8 px-6 py-8">
        {busy && (
          <Panel>
            <div role="status">
              <p className="text-xl font-bold">{busyText[busy][0]}</p>
              <p className="mt-1">{busyText[busy][1]}</p>
              {busy === "writing" && slow && (
                <p className="mt-3 text-redup">
                  Masih dikerjakan. Ini bisa makan waktu beberapa menit. Kamu tidak perlu menekan apa pun.
                </p>
              )}
            </div>
            <div
              aria-hidden="true"
              className="mt-4 h-3 rounded-full bg-marka motion-safe:animate-pulse"
            />
          </Panel>
        )}

        {problem && !busy && (
          <Panel>
            <Problem
              title={problem.error.endsWith("_limit") ? "Batas tercapai" : undefined}
              message={problem.message}
            />
            {(view.canWrite || view.writing) && problem.error !== "session_limit" && (
              <button type="button" className={`${primaryButton} mt-4`} onClick={write}>
                Coba lagi
              </button>
            )}
            {!letter && (
              <Link
                href={page}
                className="mt-3 flex min-h-11 items-center justify-center font-semibold underline underline-offset-4"
              >
                Kembali ke kasus
              </Link>
            )}
          </Panel>
        )}

        {letter && editing && !busy && (
          <EditLetter
            key={letter.draftId}
            letter={letter}
            onClose={() => setEditing(false)}
            onSave={async (edit) => {
              const saved = await run("saving", () =>
                send<AppealView>(`${api}/draft`, edit, "PATCH"),
              );
              if (saved) setEditing(false);
            }}
          />
        )}

        {letter && !editing && (
          <>
            {rating && <Rating rating={rating} outdated={false} />}
            <LetterText letter={letter} view={view} />

            {incomplete && (
              <Panel>
                <h2 className="text-xl font-bold">Ini satu-satunya bandingmu</h2>
                <p className="mt-2">Yang masih kurang:</p>
                {missing}
              </Panel>
            )}

            <div className="space-y-3">
              {incomplete ? (
                <>
                  <button type="button" disabled={!!busy} className={primaryButton} onClick={backToCase}>
                    Tambah bukti dulu
                  </button>
                  <button
                    type="button"
                    disabled={!!busy}
                    className={secondaryButton}
                    onClick={() => setConfirming(true)}
                  >
                    Setujui dan kirim
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!!busy}
                  className={primaryButton}
                  onClick={() => setConfirming(true)}
                >
                  Setujui dan kirim
                </button>
              )}
              <button
                type="button"
                disabled={!!busy}
                className={secondaryButton}
                onClick={() => setEditing(true)}
              >
                Ubah
              </button>
              <CancelCase caseId={view.caseId} disabled={!!busy} />
              {!incomplete && (
                <button
                  type="button"
                  disabled={!!busy}
                  className="min-h-11 w-full font-semibold underline underline-offset-4 disabled:opacity-60"
                  onClick={backToCase}
                >
                  Kembali ke kasus
                </button>
              )}
              <p className="text-sm text-redup">
                Kalau kembali ke kasus, surat ini dihapus dan ditulis ulang nanti. Batas banding:{" "}
                {view.deadline}.
              </p>
            </div>
          </>
        )}
      </div>

      {confirming && (
        <Confirm
          title={
            letter?.kind === "explanation"
              ? "Surat ini memakai satu-satunya kesempatan bandingmu. Kirim sekarang?"
              : "Banding hanya bisa dikirim satu kali. Kirim sekarang?"
          }
          confirm="Ya, kirim"
          onConfirm={approveAndSend}
          onClose={() => setConfirming(false)}
        >
          {missing && (
            <>
              <p className="mt-3">Yang masih kurang:</p>
              {missing}
            </>
          )}
        </Confirm>
      )}
    </main>
  );
}
