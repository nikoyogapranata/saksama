"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "./case-client";

export function StartCase({ label = "Coba kasus Budi" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setProblem(null);
    const answer = await send("/api/cases", { scenario: "budi" });
    if (answer.ok) return router.push(`/kasus/${answer.view.id}`);
    setProblem(answer.message);
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="min-h-14 w-full rounded-lg bg-marka px-5 text-lg font-bold disabled:cursor-wait"
      >
        {busy ? "Menyiapkan kasus…" : label}
      </button>
      {problem && (
        <p role="alert" className="mt-3 font-semibold">
          {problem}
        </p>
      )}
    </>
  );
}
