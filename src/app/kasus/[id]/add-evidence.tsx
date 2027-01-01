"use client";

import { useId, useState } from "react";
import { MAX_IMAGE_BYTES } from "@/lib/image";
import { secondaryButton } from "./sections";

const kinds = {
  photo: "Foto",
  chat: "Chat",
  call_log: "Log panggilan",
  location: "Riwayat lokasi",
  order: "Riwayat pesanan",
} as const;
export type Kind = keyof typeof kinds;

/** "Pakai foto contoh", or upload one image. */
export function AddEvidence({
  canUseSample,
  defaultKind = "photo",
  onAdd,
}: {
  canUseSample: boolean;
  defaultKind?: Kind;
  onAdd: (body: object | FormData) => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<Kind>(defaultKind);
  const [problem, setProblem] = useState<string | null>(null);

  function upload(file: File | undefined) {
    if (!file) return;
    // Check here too: a server limit would refuse a big file without a clear message.
    if (file.size > MAX_IMAGE_BYTES) {
      setProblem("Gambar ini terlalu besar. Ukuran paling besar 4 MB.");
      return;
    }
    const body = new FormData();
    body.set("file", file);
    body.set("kind", kind);
    body.set("label", `${kinds[kind]} tambahan`);
    onAdd(body);
  }

  return (
    <div className="space-y-4">
      {canUseSample && (
        <div>
          <button type="button" className={secondaryButton} onClick={() => onAdd({ sample: true })}>
            Pakai foto contoh
          </button>
          <p className="mt-1 text-sm text-redup">Foto tiruan yang sudah disiapkan untuk demo.</p>
        </div>
      )}
      <fieldset className="rounded-lg border-2 border-aspal/30 p-4">
        <legend className="px-1 font-bold">Unggah gambar sendiri</legend>
        <label htmlFor={`${id}-kind`} className="text-sm text-redup">
          Jenis bukti
        </label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value as Kind)}
          className="mt-1 min-h-12 w-full rounded-lg border-2 border-aspal/40 bg-white px-3"
        >
          {Object.entries(kinds).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        <label
          htmlFor={`${id}-file`}
          className="mt-3 flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 border-aspal font-bold focus-within:outline-2 focus-within:outline-offset-2"
        >
          Pilih gambar
          <input
            id={`${id}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <p className="mt-2 text-sm text-redup">
          JPG, PNG, atau WebP. Paling besar 4 MB. Jangan unggah data asli.
        </p>
        {problem && (
          <p role="alert" className="mt-2 font-semibold">
            {problem}
          </p>
        )}
      </fieldset>
    </div>
  );
}
