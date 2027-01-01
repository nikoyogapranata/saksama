"use client";

import { useState } from "react";
import type { AppealView } from "@/lib/appeal-view";
import { primaryButton, secondaryButton } from "../sections";
import { Gaps } from "./letter";

type Shown = NonNullable<AppealView["letter"]>;

function Field({
  label,
  value,
  required,
  onChange,
}: {
  label: string;
  value: string;
  required?: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <label className="block">
      <span className="font-bold">{label}</span>
      <textarea
        required={required}
        maxLength={600}
        rows={4}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border-2 border-aspal/40 bg-white p-3"
      />
    </label>
  );
}

export function EditLetter({
  letter,
  onSave,
  onClose,
}: {
  letter: Shown;
  onSave: (edit: object) => void;
  onClose: () => void;
}) {
  const [opening, setOpening] = useState(letter.opening.text);
  const [claims, setClaims] = useState(letter.claims.map(({ text }) => text));
  const [request, setRequest] = useState(letter.request.text);
  const [addition, setAddition] = useState("");
  const isEmpty = [...claims, addition].every((text) => text.trim() === "");

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ draftId: letter.draftId, opening, claims, request, addition });
      }}
    >
      <div className="border-l-4 border-marka pl-4">
        <h2 className="text-xl font-bold">Tulis hanya yang benar-benar terjadi.</h2>
        <p className="mt-1">
          Teks yang kamu ubah dicatat sebagai pernyataanmu, dan tidak lagi terhubung ke bukti.
        </p>
      </div>
      <Field label="Pembuka" value={opening} required onChange={setOpening} />
      <p>Kosongkan satu bagian untuk menghapusnya.</p>
      {claims.map((text, index) => (
        <Field
          key={index}
          label={`Bagian ${index + 1}`}
          value={text}
          onChange={(next) => setClaims(claims.map((old, i) => (i === index ? next : old)))}
        />
      ))}
      <Field label="Tambah penjelasanmu (boleh kosong)" value={addition} onChange={setAddition} />
      {letter.gaps.length > 0 && (
        <div>
          <Gaps gaps={letter.gaps} />
          <p className="mt-2 text-sm text-redup">
            Bagian ini ditulis aplikasi dari hasil pemeriksaan dan tidak bisa diubah.
          </p>
        </div>
      )}
      <Field label="Permintaan" value={request} required onChange={setRequest} />
      <div className="space-y-3">
        <button type="submit" disabled={isEmpty} className={primaryButton}>
          Simpan perubahan
        </button>
        <button type="button" className={secondaryButton} onClick={onClose}>
          Jangan ubah
        </button>
      </div>
    </form>
  );
}
