"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { primaryButton, secondaryButton } from "./sections";

/** A question that must be answered before anything happens. */
export function Confirm({
  title,
  children,
  confirm,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border-2 border-aspal bg-white p-5 text-aspal backdrop:bg-aspal/70"
    >
      <h2 id={titleId} className="text-xl leading-snug font-bold">
        {title}
      </h2>
      {children}
      <div className="mt-5 space-y-3">
        <button type="button" className={primaryButton} onClick={onConfirm}>
          {confirm}
        </button>
        <button type="button" className={secondaryButton} onClick={onClose}>
          Kembali
        </button>
      </div>
    </dialog>
  );
}
