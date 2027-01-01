import Image from "next/image";
import type { AppealView, PartView } from "@/lib/appeal-view";

type Shown = NonNullable<AppealView["letter"]>;

function Source({ part, view }: { part: PartView; view: AppealView }) {
  const names = view.evidence.filter(({ id }) => part.evidenceIds.includes(id)).map((e) => e.label);
  if (part.own || part.statements.length > 0) names.push("Pernyataanmu");
  return <span className="mt-1 block text-sm font-semibold text-redup">{names.join(", ")}</span>;
}

function Claim({ part, view }: { part: PartView; view: AppealView }) {
  const evidence = view.evidence.filter(({ id }) => part.evidenceIds.includes(id));
  if (evidence.length === 0 && part.statements.length === 0) {
    return (
      <div className="py-4">
        <p className="text-lg">{part.text}</p>
        <Source part={part} view={view} />
      </div>
    );
  }
  return (
    <details className="group py-4">
      <summary className="cursor-pointer list-none">
        <span className="text-lg">{part.text}</span>
        <Source part={part} view={view} />
        <span className="mt-1 block font-semibold underline underline-offset-4">
          <span className="group-open:hidden">Lihat bukti</span>
          <span className="hidden group-open:inline">Tutup bukti</span>
        </span>
      </summary>
      <div className="mt-3 space-y-4">
        {part.statements.map((text) => (
          <p key={text} className="border-l-4 border-marka pl-4">
            Jawabanmu: {text}
          </p>
        ))}
        {evidence.map(({ id, label }) => (
          <Image
            key={id}
            src={`/api/cases/${view.caseId}/evidence/${id}/image`}
            alt={`Gambar bukti: ${label}`}
            width={900}
            height={1200}
            unoptimized
            loading="lazy"
            className="h-auto w-full rounded-lg border border-aspal/20"
          />
        ))}
      </div>
    </details>
  );
}

/** The letter as it will be sent. Tapping a claim opens its evidence. */
export function LetterText({ letter, view }: { letter: Shown; view: AppealView }) {
  return (
    <section aria-labelledby="surat">
      <h2 id="surat" className="text-xl font-bold">
        {letter.kind === "appeal" ? "Surat banding" : "Surat penjelasan"}
      </h2>
      <p className="mt-1 text-redup">
        {letter.writtenBy}
        {letter.edited && ", lalu kamu ubah"}
      </p>
      <div className="mt-4 rounded-lg bg-white p-5">
        <p className="text-lg">{letter.opening.text}</p>
        {letter.opening.own && <Source part={letter.opening} view={view} />}
        <ol className="mt-3 divide-y divide-aspal/15 border-y border-aspal/15">
          {letter.claims.map((claim, index) => (
            <li key={index}>
              <Claim part={claim} view={view} />
            </li>
          ))}
        </ol>
        <Gaps gaps={letter.gaps} />
        <p className="mt-4 text-lg">{letter.request.text}</p>
        {letter.request.own && <Source part={letter.request} view={view} />}
      </div>
    </section>
  );
}

export function Gaps({ gaps }: { gaps: string[] }) {
  if (gaps.length === 0) return null;
  return (
    <div className="mt-4">
      <p className="font-bold">Yang disampaikan dengan jujur</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {gaps.map((gap) => (
          <li key={gap}>{gap}</li>
        ))}
      </ul>
    </div>
  );
}
