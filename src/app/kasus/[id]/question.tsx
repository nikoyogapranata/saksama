"use client";

import { useState } from "react";
import type { CaseView } from "@/lib/case-view";
import { AddEvidence, type Kind } from "./add-evidence";
import { Panel, primaryButton, secondaryButton } from "./sections";

const kindFor: Record<string, Kind> = { R1: "order", R2: "location", R3: "call_log", R6: "chat" };

/** The one thing the agent needs from the driver now. */
export function Question({
  question,
  canUseSample,
  onAnswer,
  onAdd,
}: {
  question: NonNullable<CaseView["question"]>;
  canUseSample: boolean;
  onAnswer: (body: object) => void;
  onAdd: (body: object | FormData) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const { item, kind } = question;

  return (
    <Panel>
      <h2 className="text-xl leading-snug font-bold">{question.text}</h2>
      <div className="mt-5 space-y-3">
        {kind === "evidence" && (
          <>
            {adding ? (
              <AddEvidence
                canUseSample={canUseSample}
                defaultKind={kindFor[item]}
                onAdd={onAdd}
              />
            ) : (
              <button type="button" className={primaryButton} onClick={() => setAdding(true)}>
                Tambah bukti
              </button>
            )}
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onAnswer({ item, choice: "none" })}
            >
              Saya tidak punya
            </button>
          </>
        )}

        {kind === "explanation" && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              onAnswer({ item, choice: "text", text });
            }}
          >
            <label htmlFor="penjelasan" className="font-bold">
              Penjelasanmu
            </label>
            <textarea
              id="penjelasan"
              required
              maxLength={500}
              rows={4}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="w-full rounded-lg border-2 border-aspal/40 p-3"
            />
            <button type="submit" disabled={text.trim() === ""} className={primaryButton}>
              Kirim penjelasan
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onAnswer({ item, choice: "none" })}
            >
              Saya tidak punya
            </button>
          </form>
        )}

        {kind === "confirmation" && (
          <>
            <p>Jawab dengan jujur. Jawabanmu dicatat sebagai pernyataanmu.</p>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onAnswer({ item, choice: "yes" })}
            >
              Ya, itu benar
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onAnswer({ item, choice: "no" })}
            >
              Bukan, itu tidak benar
            </button>
          </>
        )}
      </div>
    </Panel>
  );
}
