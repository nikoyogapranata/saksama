"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaseView } from "@/lib/case-view";
import { send, type ApiAnswer } from "../../case-client";
import { Evidence } from "./evidence";
import { Question } from "./question";
import { Panel, primaryButton, Rating, Summary, Timeline, Trail } from "./sections";

type Busy = { kind: "reading" | "checking" | "sending"; label: string };
type Problem = { error: string; message: string };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function CaseScreen({ initial }: { initial: CaseView }) {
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
      /** "busy" means another tab, or a request from before a refresh, is still working. */
      const patiently = async (path: string, body: object) => {
        let answer = await send(path, body);
        for (let i = 0; i < 60 && !answer.ok && answer.error === "busy"; i++) {
          await wait(3000);
          answer = await send(path, body);
        }
        return answer;
      };

      const waiting = (e: CaseView["evidence"][number]) =>
        e.status === "unread" || (retryFailed && e.status === "failed");
      for (const { id, label } of current.evidence.filter(waiting)) {
        setBusy({ kind: "reading", label });
        const answer = await patiently(`${base}/read`, { evidenceId: id });
        if (!answer.ok) return failed(answer);
        show(answer.view);
      }
      // A second round is needed only when the case changed during the check.
      for (let round = 0; round < 3 && current.readyToCheck; round++) {
        setBusy({ kind: "checking", label: "Mencocokkan jam, nomor pesanan, dan tempat" });
        const answer = await patiently(`${base}/check`, {});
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

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-kabut">
      <header className="bg-aspal px-6 pt-10 pb-8 text-white">
        <p className="text-lg font-bold">Saksama</p>
        <h1 className="mt-6 text-3xl font-extrabold">Kasus Budi</h1>
        <p className="mt-2 text-white/85">Data tiruan. OjekNusa adalah platform fiktif.</p>
      </header>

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
              <div role="alert">
                <p className="flex items-center gap-2 text-xl font-bold">
                  <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-aspal text-base text-white">
                    !
                  </span>
                  {problem.error.endsWith("_limit") ? "Batas tercapai" : "Belum berhasil"}
                </p>
                <p className="mt-2 text-lg">{problem.message}</p>
                {problem.error === "session_limit" && (
                  <p className="mt-2">Hasil yang sudah ada tetap tersimpan dan bisa kamu lihat di bawah.</p>
                )}
              </div>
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

          {view.rating && view.checked && !view.question && !isBusy && (
            <button type="button" disabled className={primaryButton}>
              Tulis banding (segera)
            </button>
          )}
        </div>

        {view.summary && <Summary summary={view.summary} />}
        {view.timeline.length > 0 && <Timeline points={view.timeline} />}
        <Evidence
          caseId={view.id}
          items={view.evidence}
          busy={isBusy}
          canAdd={!view.reading && view.question?.kind !== "evidence"}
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
