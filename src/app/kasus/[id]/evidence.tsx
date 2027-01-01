"use client";

import Image from "next/image";
import { useState } from "react";
import type { CaseView } from "@/lib/case-view";
import { AddEvidence } from "./add-evidence";
import { secondaryButton } from "./sections";

const statusNames = { unread: "Belum dibaca", read: "Sudah dibaca", failed: "Gagal dibaca" };

export function Evidence({
  caseId,
  items,
  busy,
  locked,
  canAdd,
  canUseSample,
  onReread,
  onAdd,
}: {
  caseId: string;
  items: CaseView["evidence"];
  busy: boolean;
  /** The letter is written, sent or cancelled, so the evidence cannot change. */
  locked: boolean;
  /** False while the question above already offers "Tambah bukti". */
  canAdd: boolean;
  canUseSample: boolean;
  onReread: (id: string, label: string) => void;
  onAdd: (body: object | FormData) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="bukti">
      <h2 id="bukti" className="text-xl font-bold">
        Bukti
      </h2>
      <ul className="mt-4 divide-y divide-aspal/15 border-y border-aspal/15">
        {items.map((item) => (
          <li key={item.id} className="py-4">
            <p className="text-lg font-bold">{item.label}</p>
            <p className="text-sm text-redup">{item.readBy ?? statusNames[item.status]}</p>
            {item.isNotice && item.status === "read" && (
              <p className="mt-2">Isinya ada di bagian Surat sanksi.</p>
            )}
            {item.facts.length > 0 && (
              <ul className="mt-2 space-y-2">
                {item.facts.map((fact) => (
                  <li key={fact.id}>
                    {fact.text}
                    {fact.time && <span className="block text-sm text-redup">{fact.time}</span>}
                    {fact.unsure && (
                      <span className="block text-sm font-semibold">
                        Sulit dibaca, jadi belum dihitung sebagai bukti.
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {!item.isNotice && item.status === "read" && item.facts.length === 0 && (
              <p className="mt-2">Tidak ada yang berhubungan dengan kasus ini.</p>
            )}
            <details className="mt-3">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
                Lihat gambar
              </summary>
              <Image
                src={`/api/cases/${caseId}/evidence/${item.id}/image`}
                alt={`Gambar bukti: ${item.label}`}
                width={900}
                height={1200}
                unoptimized
                loading="lazy"
                className="mt-2 h-auto w-full rounded-lg border border-aspal/20"
              />
            </details>
            {item.status === "read" && !locked && (
              <button
                type="button"
                disabled={busy}
                className="min-h-11 font-semibold underline underline-offset-4 disabled:opacity-60"
                onClick={() => onReread(item.id, item.label)}
              >
                Baca ulang dengan AI
              </button>
            )}
          </li>
        ))}
      </ul>
      {canAdd && (
        <div className="mt-5">
          {adding && !busy ? (
            <AddEvidence
              canUseSample={canUseSample}
              onAdd={(body) => {
                setAdding(false);
                onAdd(body);
              }}
            />
          ) : (
            <button
              type="button"
              disabled={busy}
              className={secondaryButton}
              onClick={() => setAdding(true)}
            >
              Tambah bukti
            </button>
          )}
        </div>
      )}
    </section>
  );
}
