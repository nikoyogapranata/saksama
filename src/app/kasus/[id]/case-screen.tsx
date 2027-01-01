"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CaseView } from "@/lib/case-view";
import { send, sendPatiently, type ApiAnswer } from "../../case-client";
import { StartCase } from "../../start-case";
import { CancelCase } from "./cancel-case";
import { Evidence } from "./evidence";
import { Question } from "./question";
import {
  PageHeader,
  Panel,
  primaryButton,
  primaryLink,
  Problem as ProblemText,
  Rating,
  Summary,
  Timeline,
  Trail,
} from "./sections";

type Busy = { kind: "reading" | "checking" | "sending"; label: string };
type Problem = { error: string; message: string };

export function CaseScreen({ initial }: { initial: CaseView }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const working = useRef(false);
  const base = `/api/cases/${initial.id}`;

  /** Reads what is unread, then checks. The server saves every step, so a refresh continues. */
  const proceed = useCallback(
    async (start: CaseView, retryFailed = false) => {
      let current = start;
      const show = (next: CaseView) => {
        current = next;
        setView(next);
      };
      const failed = async (answer: ApiAnswer & { ok: false }) => {
        const fresh = await send(base);
        if (fresh.ok) show(fresh.view);
        setProblem({ error: answer.error, message: answer.message });
      };

      const waiting = (e: CaseView["evidence"][number]) =>
        e.status === "unread" || (retryFailed && e.status === "failed");
      for (const { id, label } of current.evidence.filter(waiting)) {
        setBusy({ kind: "reading", label });
        const answer = await sendPatiently(`${base}/read`, { evidenceId: id });
        if (!answer.ok) return failed(answer);
        show(answer.view);
      }
      // A second round is needed only when the case changed during the check.
      for (let round = 0; round < 3 && current.readyToCheck; round++) {
        setBusy({ kind: "checking", label: "Mencocokkan jam, nomor pesanan, dan tempat" });
        const answer = await sendPatiently(`${base}/check`, {});
        if (!answer.ok) return failed(answer);
        show(answer.view);
      }
    },
    [base],
  );

  /** One action at a time. */
  const run = useCallback(async (action: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setProblem(null);
    try {
      await action();
    } finally {
      working.current = false;
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void run(() => proceed(initial));
  }, [run, proceed, initial]);

  const submit = (path: string, body: object | FormData, label: string) =>
    run(async () => {
      setBusy({ kind: "sending", label });
      const answer = await send(`${base}/${path}`, body);
      if (!answer.ok) {
        const fresh = await send(base);
        if (fresh.ok) setView(fresh.view);
        setProblem({ error: answer.error, message: answer.message });
        return;
      }
      setView(answer.view);
      await proceed(answer.view);
    });

  const readCount = view.evidence.filter(({ status }) => status === "read").length;
  const canRetry =
    problem !== null &&
    busy === null &&
    problem.error !== "session_limit" &&
    (view.readyToCheck || view.evidence.some(({ status }) => status !== "read"));
  const isBusy = busy !== null;
  const letterPage = `/kasus/${view.id}/periksa`;
  const canWrite = view.stage === "open" && view.checked && !view.question && !isBusy;

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-kabut">
      <PageHeader title="Kasus Budi" />

      <div className="space-y-10 px-6 py-8">
        <div className="space-y-4">
          {busy && (
            <Panel>
              <div role="status">
                <p className="text-xl font-bold">
                  {busy.kind === "reading"
                    ? "Membaca bukti…"
                    : busy.kind === "checking"
                      ? "Mencocokkan bukti…"
                      : "Mengirim…"}
                </p>
                <p className="mt-1">{busy.label}</p>
                {view.reading && (
                  <p className="mt-3 text-redup">
                    {readCount} dari {view.evidence.length} gambar sudah dibaca
                  </p>
                )}
              </div>
              {view.reading && (
                <div aria-hidden="true" className="mt-3 h-3 rounded-full border-2 border-aspal">
                  <div
                    className="h-full rounded-full bg-marka"
                    style={{ width: `${(100 * readCount) / view.evidence.length}%` }}
                  />
                </div>
              )}
            </Panel>
          )}

          {problem && (
            <Panel>
              <ProblemText
                title={problem.error.endsWith("_limit") ? "Batas tercapai" : undefined}
                message={problem.message}
              />
              {problem.error === "session_limit" && (
                <p className="mt-2">Hasil yang sudah ada tetap tersimpan dan bisa kamu lihat di bawah.</p>
              )}
              {canRetry && (
                <button
                  type="button"
                  className={`${primaryButton} mt-4`}
                  onClick={() => run(() => proceed(view, true))}
                >
                  Coba lagi
                </button>
              )}
            </Panel>
          )}

          {view.question && !isBusy && (
            <Question
              key={view.question.item}
              question={view.question}
              canUseSample={view.canUseSamplePhoto}
              onAnswer={(body) => submit("answer", body, "Menyimpan jawabanmu")}
              onAdd={(body) => submit("evidence", body, "Menambahkan bukti")}
            />
          )}

          {view.rating && <Rating rating={view.rating} outdated={!view.checked} />}

          {canWrite && view.rating?.value !== "lemah" && (
            <button type="button" className={primaryButton} onClick={() => router.push(letterPage)}>
              Tulis banding
            </button>
          )}
          {canWrite && view.rating?.value === "lemah" && (
            <Panel>
              <h2 className="text-xl font-bold">Kamu bisa menjelaskan dengan jujur</h2>
              <p className="mt-2">
                Saksama tidak menulis bantahan untuk kasus ini. Kamu bisa mengirim surat penjelasan,
                atau menyimpan kesempatan bandingmu.
              </p>
              <div className="mt-5 space-y-3">
                <button type="button" className={primaryButton} onClick={() => router.push(letterPage)}>
                  Tulis surat penjelasan
                </button>
                <CancelCase caseId={view.id} label="Simpan kesempatan bandingku" />
              </div>
            </Panel>
          )}
          {view.stage === "draft" && (
            <Link href={letterPage} className={primaryLink}>
              Lihat surat
            </Link>
          )}
          {view.stage === "sent" && (
            <Link href={`/kasus/${view.id}/status`} className={primaryLink}>
              Lihat status banding
            </Link>
          )}
          {view.stage === "cancelled" && (
            <Panel>
              <h2 className="text-xl font-bold">Kasus ini dibatalkan</h2>
              <p className="mt-2 mb-5">Tidak ada yang dikirim. Kesempatan bandingmu belum terpakai.</p>
              <StartCase label="Ulangi demo" />
            </Panel>
          )}
        </div>

        {view.summary && <Summary summary={view.summary} />}
        {view.timeline.length > 0 && <Timeline points={view.timeline} />}
        <Evidence
          caseId={view.id}
          items={view.evidence}
          busy={isBusy}
          locked={view.stage !== "open"}
          canAdd={view.stage === "open" && !view.reading && view.question?.kind !== "evidence"}
          canUseSample={view.canUseSamplePhoto}
          onReread={(id, label) =>
            submit("read", { evidenceId: id, reread: true }, `Membaca ulang: ${label}`)
          }
          onAdd={(body) => submit("evidence", body, "Menambahkan bukti")}
        />
        <Trail steps={view.steps} />
      </div>
    </main>
  );
}
