"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { AppealView } from "@/lib/appeal-view";
import { send } from "../../case-client";
import { Confirm } from "./confirm";
import { secondaryButton } from "./sections";

/** Ends the case without sending. The next page says that the appeal is unused. */
export function CancelCase({
  caseId,
  label = "Batalkan",
  disabled = false,
}: {
  caseId: string;
  label?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const working = useRef(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function cancel() {
    if (working.current) return;
    working.current = true;
    setAsking(false);
    setProblem(null);
    const answer = await send<AppealView>(`/api/cases/${caseId}/cancel`, {});
    working.current = false;
    if (!answer.ok) return setProblem(answer.message);
    router.push(`/kasus/${caseId}/periksa`);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={secondaryButton}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
      {problem && (
        <p role="alert" className="font-semibold">
          {problem}
        </p>
      )}
      {asking && (
        <Confirm
          title="Batalkan kasus ini?"
          confirm="Ya, batalkan"
          onConfirm={cancel}
          onClose={() => setAsking(false)}
        >
          <p className="mt-2">
            Tidak ada yang dikirim, jadi kesempatan bandingmu belum terpakai. Kasus demo ini ditutup.
          </p>
        </Confirm>
      )}
    </>
  );
}
