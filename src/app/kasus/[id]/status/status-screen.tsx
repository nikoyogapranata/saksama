"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { rules } from "@/data/rulebook";
import type { AppealView } from "@/lib/appeal-view";
import { send } from "../../../case-client";
import { StartCase } from "../../../start-case";
import { PageHeader, Panel, primaryButton, Problem } from "../sections";

type Submission = NonNullable<AppealView["submission"]>;
const stages = [
  ["sent", "Terkirim"],
  ["reviewing", "Sedang ditinjau OjekNusa"],
  ["answered", "Sudah dijawab"],
] as const;

export function StatusScreen({ caseId, initial }: { caseId: string; initial: Submission }) {
  const [submission, setSubmission] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const working = useRef(false);
  const { stage, reply } = submission;
  const now = stages.findIndex(([id]) => id === stage);

  async function advance() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    const answer = await send<AppealView>(`/api/cases/${caseId}/advance`, { from: stage });
    if (answer.ok && answer.view.submission) setSubmission(answer.view.submission);
    if (!answer.ok) setProblem(answer.message);
    working.current = false;
    setBusy(false);
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-kabut">
      <PageHeader title="Status banding" />
      <div className="space-y-8 px-6 py-8">
        <ol className="space-y-4">
          {stages.map(([id, name], index) => (
            <li
              key={id}
              aria-current={index === now ? "step" : undefined}
              className="flex items-start gap-4"
            >
              <span
                aria-hidden="true"
                className={`grid size-8 shrink-0 place-items-center rounded-full border-2 border-aspal font-bold ${
                  index <= now ? "bg-marka" : ""
                }`}
              >
                {index <= now ? "✓" : index + 1}
              </span>
              <div>
                <p className={`text-lg ${index === now ? "font-bold" : ""}`}>{name}</p>
                {id === "sent" && <p className="text-sm text-redup">{submission.sentAt}</p>}
                {index > now && <p className="text-sm text-redup">Belum</p>}
              </div>
            </li>
          ))}
        </ol>

        {reply && (
          <Panel>
            <p className="inline-block rounded border border-aspal/40 px-2 py-0.5 text-sm font-semibold">
              Balasan simulasi, bukan AI
            </p>
            <h2 className="mt-3 text-2xl font-extrabold">
              {reply.accepted ? "Banding diterima" : "Banding ditolak"}
            </h2>
            <p className="mt-2 text-lg">{reply.reason}</p>
            {reply.missing.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {reply.missing.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            )}
            <p className="mt-4 border-l-4 border-marka pl-4">
              <span className="block text-sm text-redup">Aturan fiktif untuk demo</span>
              <span className="font-bold">{reply.rule}.</span> {rules[reply.rule]}
            </p>
          </Panel>
        )}

        {reply && (
          <section aria-labelledby="berikutnya">
            <h2 id="berikutnya" className="text-xl font-bold">
              Yang masih bisa kamu lakukan
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>Simpan salinan surat dan semua buktimu.</li>
              {reply.accepted ? (
                <li>Tanyakan langkah berikutnya ke layanan bantuan OjekNusa.</li>
              ) : (
                <>
                  <li>Minta penjelasan tertulis dari layanan bantuan OjekNusa.</li>
                  <li>Minta pendampingan dari komunitas driver atau lembaga bantuan hukum.</li>
                </>
              )}
            </ul>
            <p className="mt-3 text-redup">
              Jawaban OjekNusa final (ON-03), jadi banding tidak bisa dikirim lagi.
            </p>
          </section>
        )}

        {problem && (
          <Panel>
            <Problem message={problem} />
          </Panel>
        )}

        {stage === "answered" ? (
          <StartCase label="Ulangi demo" />
        ) : (
          <div>
            <button type="button" disabled={busy} className={primaryButton} onClick={advance}>
              {busy ? "Memajukan waktu…" : "Majukan waktu simulasi"}
            </button>
            <p className="mt-2 text-sm text-redup">
              Dalam cerita ini, OjekNusa menjawab paling lama 3 hari kerja. Di demo, kamu tidak perlu menunggu.
            </p>
          </div>
        )}

        <section aria-labelledby="terkirim">
          <h2 id="terkirim" className="text-xl font-bold">
            Surat yang terkirim
          </h2>
          <p className="mt-4 rounded-lg bg-white p-5 wrap-break-word whitespace-pre-wrap">
            {submission.text}
          </p>
        </section>
        <Link
          href={`/kasus/${caseId}`}
          className="flex min-h-11 items-center justify-center font-semibold underline underline-offset-4"
        >
          Lihat kasus dan jejak kerja agen
        </Link>
      </div>
    </main>
  );
}
