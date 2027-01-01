import type { ReactNode } from "react";
import type { CaseView, PointStatus } from "@/lib/case-view";

export const primaryButton =
  "min-h-14 w-full rounded-lg bg-marka px-5 text-lg font-bold disabled:cursor-not-allowed disabled:opacity-60";
export const primaryLink = `${primaryButton} flex items-center justify-center`;
export const secondaryButton =
  "min-h-12 w-full rounded-lg border-2 border-aspal bg-white px-5 font-bold disabled:cursor-not-allowed disabled:opacity-60";

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="bg-aspal px-6 pt-10 pb-8 text-white">
      <p className="text-lg font-bold">Saksama</p>
      <h1 className="mt-6 text-3xl font-extrabold">{title}</h1>
      <p className="mt-2 text-white/85">Data tiruan. OjekNusa adalah platform fiktif.</p>
    </header>
  );
}

export function Problem({ title = "Belum berhasil", message }: { title?: string; message: string }) {
  return (
    <div role="alert">
      <p className="flex items-center gap-2 text-xl font-bold">
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-full bg-aspal text-base text-white"
        >
          !
        </span>
        {title}
      </p>
      <p className="mt-2 text-lg">{message}</p>
    </div>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <section className="rounded-lg border-2 border-aspal bg-white p-5">{children}</section>;
}

export function Rating({
  rating,
  outdated,
}: {
  rating: NonNullable<CaseView["rating"]>;
  outdated: boolean;
}) {
  const icon = { kuat: "✓", belum_jelas: "?", lemah: "!" }[rating.value];
  return (
    <section aria-labelledby="penilaian" className="rounded-lg bg-white p-5">
      <h2 id="penilaian" className="text-redup">
        Penilaian bukti
      </h2>
      <p className="mt-1 flex items-center gap-3 text-2xl font-extrabold">
        <span
          aria-hidden="true"
          className={`grid size-9 place-items-center rounded-full border-2 border-aspal text-lg ${
            rating.value === "kuat" ? "bg-marka" : "bg-white"
          }`}
        >
          {icon}
        </span>
        {rating.name}
      </p>
      <p className="mt-2">{rating.meaning}</p>
      {rating.gaps.length > 0 && (
        <ul className="mt-4 space-y-3 border-t border-aspal/20 pt-4">
          {rating.gaps.map((gap) => (
            <li key={gap.name}>
              <p className="font-bold">{gap.name}</p>
              <p className="text-redup">{gap.reason}</p>
            </li>
          ))}
        </ul>
      )}
      {outdated && (
        <p className="mt-3 text-sm text-redup">Penilaian ini dari sebelum perubahan terakhir.</p>
      )}
    </section>
  );
}

export function Summary({ summary }: { summary: NonNullable<CaseView["summary"]> }) {
  const rows = [
    ["Tuduhan", summary.accusation],
    ["Sanksi", summary.sanction],
    ["Pesanan", summary.orderCode],
    ["Batas banding", summary.deadline],
    ["Kesempatan banding", "1"],
  ];
  return (
    <section aria-labelledby="sanksi">
      <h2 id="sanksi" className="text-xl font-bold">
        Surat sanksi
      </h2>
      <dl className="mt-4 divide-y divide-aspal/15">
        {rows.map(([name, value]) => (
          <div key={name} className="py-3">
            <dt className="text-sm text-redup">{name}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.rules.length > 0 && (
        <div className="mt-3 border-l-4 border-marka pl-4">
          <p className="text-sm text-redup">Aturan fiktif untuk demo</p>
          {summary.rules.map(({ code, text }) => (
            <p key={code} className="mt-2">
              <span className="font-bold">{code}.</span> {text}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

const statusNames: Record<PointStatus, string> = {
  proven: "Ada bukti",
  incomplete: "Bukti belum lengkap",
  conflict: "Bukti tidak cocok",
  notice: "Bukan bukti",
};

function Dot({ status }: { status: PointStatus }) {
  if (status === "conflict") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className="relative mt-0.5 size-5 shrink-0 bg-kabut">
        <path d="M10 1.5 19 18H1z" fill="#fff" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M10 7v5m0 2.2v.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  const look = { proven: "bg-marka", incomplete: "bg-kabut", notice: "bg-aspal" }[status];
  return (
    <span
      aria-hidden="true"
      className={`relative mt-0.5 size-5 shrink-0 rounded-full border-2 border-aspal ${look}`}
    />
  );
}

export function Timeline({ points }: { points: CaseView["timeline"] }) {
  return (
    <section aria-labelledby="urutan">
      <h2 id="urutan" className="text-xl font-bold">
        Urutan kejadian
      </h2>
      <ol className="mt-6">
        {points.map((point, index) => (
          <li key={point.id} className="relative flex gap-4 pb-6 last:pb-0">
            {index < points.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-5 bottom-0 left-[9px] border-l-2 border-dashed border-aspal/40"
              />
            )}
            <Dot status={point.status} />
            <div>
              <p>
                {point.time && <span className="font-bold tabular-nums">{point.time} </span>}
                {point.title}
              </p>
              {point.timeNote && <p>{point.timeNote}</p>}
              <p className="text-sm text-redup">
                <span className="font-semibold">{statusNames[point.status]}.</span> {point.note}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Trail({ steps }: { steps: CaseView["steps"] }) {
  return (
    <section aria-labelledby="jejak">
      <h2 id="jejak" className="text-xl font-bold">
        Jejak kerja agen
      </h2>
      <p className="mt-1 text-redup">Apa yang dilakukan, apa yang ditemukan, dan alasannya.</p>
      {steps.length === 0 ? (
        <p className="mt-4">Belum ada langkah.</p>
      ) : (
        <ol className="mt-5 space-y-5">
          {steps.map((step) => (
            <li key={step.no} className="flex gap-4">
              <span className="w-6 shrink-0 text-right font-bold tabular-nums">{step.no}</span>
              <div className="min-w-0 wrap-break-word">
                <p className="font-bold">
                  {step.title}
                  {step.failed && " (gagal)"}
                </p>
                <p>{step.summary}</p>
                <p className="text-sm text-redup">Alasan: {step.reason}</p>
                {step.decidedBy && (
                  <p className="mt-1 inline-block rounded border border-aspal/40 px-2 py-0.5 text-sm font-semibold">
                    {step.decidedBy}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
