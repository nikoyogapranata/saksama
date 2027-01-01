import { rate, type Check, type CheckId } from "./checklist";

// Code decides which steps are allowed. AI may only pick one of them.

export const MAX_QUESTIONS = 3;
export const questionKinds = ["evidence", "explanation", "confirmation"] as const;
export type QuestionKind = (typeof questionKinds)[number];
export type NextStep =
  | { id: "continue" }
  | { id: string; item: CheckId; kind: QuestionKind };

/** The exact words the driver sees. They come from code, so they never promise anything. */
const questions: Record<CheckId, string> = {
  R1: "Belum ada bukti makanan diambil. Punya riwayat pesanan ini?",
  R2: "Belum ada bukti kamu sampai di tujuan. Punya riwayat lokasi?",
  R3: "Belum ada bukti kamu menghubungi pelanggan. Punya log panggilan?",
  R4: "Belum ada foto makanan dititipkan. Punya fotonya?",
  R5: "Foto ini belum menunjukkan nama gedung. Punya foto nama gedung dan meja satpam sekaligus?",
  R6: "Belum ada bukti pelanggan diberi tahu. Punya chat dengan pelanggan?",
  V1: "Ada tulisan yang mirip pengakuan. Apakah kamu yang menulisnya, dan benar makanan tidak kamu serahkan?",
};

export function questionText(item: CheckId, kind: QuestionKind): string {
  return kind === "explanation"
    ? "Ada bukti yang tidak cocok satu sama lain. Bisa jelaskan apa yang terjadi?"
    : questions[item];
}

/** Every step allowed now, the safest first. Questions are never asked twice. */
export function allowedSteps(checks: Check[], asked: string[]): NextStep[] {
  const proceed: NextStep = { id: "continue" };
  const canAsk = asked.length < MAX_QUESTIONS && rate(checks) === "belum_jelas";
  if (!canAsk) return [proceed];

  const ask = (check: Check, kind: QuestionKind): NextStep => ({
    id: `ask:${check.item}`,
    item: check.item,
    kind,
  });
  const open = checks.filter(({ item, result }) => result !== "met" && !asked.includes(item));
  // A possible confession must be cleared up by the driver before anything else.
  const admission = open.find(({ item }) => item === "V1");
  if (admission) return [ask(admission, "confirmation")];
  return [
    ...open.filter(({ result }) => result === "conflict").map((check) => ask(check, "explanation")),
    ...open.filter(({ result }) => result !== "conflict").map((check) => ask(check, "evidence")),
    proceed,
  ];
}
