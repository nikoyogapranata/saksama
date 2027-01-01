import "server-only";
import { rules } from "@/data/rulebook";
import { ratingNames } from "./check-case";
import type { CheckId, CheckResult } from "./checklist";
import { itemNames } from "./choose-step";
import { questionText, type QuestionKind } from "./next-step";
import { sourceLabel } from "./read-case";
import { hasLaterSample } from "./samples";
import type { Rating } from "./schemas";
import type { StoredCase } from "./store";
import { wibLongDate, wibTime } from "./wib";

// Turns a stored case into exactly what the screen shows. No hashes, no file paths.

export type PointStatus = "proven" | "incomplete" | "conflict" | "notice";
export type CaseView = {
  id: string;
  /** open: evidence can still change. draft: a letter waits for approval. */
  stage: "open" | "draft" | "sent" | "cancelled";
  /** Some starting images are not read yet. */
  reading: boolean;
  readyToCheck: boolean;
  checked: boolean;
  summary: {
    accusation: string;
    sanction: string;
    orderCode: string;
    rules: { code: string; text: string }[];
    deadline: string;
  } | null;
  rating: { value: Rating; name: string; meaning: string; gaps: { name: string; reason: string }[] } | null;
  timeline: { id: string; title: string; time: string | null; timeNote: string | null; status: PointStatus; note: string }[];
  evidence: {
    id: string;
    label: string;
    status: "unread" | "read" | "failed";
    readBy: string | null;
    isNotice: boolean;
    facts: { id: string; text: string; time: string | null; unsure: boolean }[];
  }[];
  question: { item: CheckId; kind: QuestionKind; text: string } | null;
  canUseSamplePhoto: boolean;
  steps: { no: number; title: string; summary: string; reason: string; failed: boolean; decidedBy: string | null }[];
};

const meanings: Record<Rating, string> = {
  kuat: "Bukti sudah lengkap dan cocok. Ini bukan jaminan banding diterima.",
  belum_jelas: "Masih ada yang kurang atau belum cocok.",
  lemah: "Bukti atau jawabanmu membenarkan pelanggaran. Ceritakan dengan jujur di banding.",
};

const toolNames: Record<string, string> = {
  read_notice: "Membaca surat sanksi",
  read_evidence: "Membaca bukti",
  find_rule: "Mencari aturan",
  compare_evidence: "Mencocokkan bukti",
  ask_driver: "Memilih langkah berikutnya",
  continue: "Memilih langkah berikutnya",
  answer: "Menerima jawabanmu",
  write_draft: "Menulis draf",
  edit_draft: "Menyimpan perubahanmu",
  send: "Mengirim banding",
};

function decidedLabel(step: StoredCase["steps"][number]): string | null {
  switch (step.decided_by) {
    case "ai":
      return `Dipilih AI (${step.decided_model})`;
    case "saved":
      return `Hasil tersimpan, dipilih AI sebelumnya (${step.decided_model})`;
    case "rule":
      return "Dipilih oleh aturan aplikasi";
    case "mock":
      return "Data tiruan, bukan AI";
    default:
      return null;
  }
}

/** A clock in a photo can be wrong, so it is what the photo shows, not a proven time. */
const photoTime = (iso: string) => `Foto menunjukkan jam ${wibTime(iso)}`;

function timelineOf(found: StoredCase): CaseView["timeline"] {
  if (found.checks.length === 0) return [];
  const check = (item: CheckId) => found.checks.find((c) => c.item === item);
  const status = (result: CheckResult | undefined): PointStatus =>
    result === "met" ? "proven" : result === "conflict" ? "conflict" : "incomplete";
  const timeOf = (type: string, item: CheckId) => {
    const ids = check(item)?.evidence_ids ?? [];
    const times = found.evidence
      .filter(({ id }) => ids.includes(id))
      .flatMap(({ facts }) => facts.filter((f) => f.type === type && f.occurred_at))
      .map((f) => f.occurred_at!);
    return times.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
  };
  const point = (id: string, title: string, item: CheckId) => {
    const time = timeOf(id, item);
    return {
      id,
      title,
      time: time && wibTime(time),
      timeNote: null,
      status: status(check(item)?.result),
      note: check(item)?.reason ?? "",
    };
  };

  // The handover needs both: the photo of the food, and proof of the building.
  const [photo, place] = [check("R4"), check("R5")];
  const weakest = photo?.result === "met" ? place : photo;
  const handover = timeOf("handover", "R4");
  return [
    point("pickup", "Makanan diambil", "R1"),
    point("arrival", "Sampai di tujuan", "R2"),
    point("contact", "Menghubungi pelanggan", "R3"),
    {
      id: "handover",
      title: "Makanan dititipkan",
      time: null,
      timeNote: handover && photoTime(handover),
      status: status(weakest?.result),
      note: weakest?.reason ?? "",
    },
    point("message", "Memberi tahu pelanggan", "R6"),
    {
      id: "report",
      title: "Pelanggan melapor",
      time: found.notice?.reportedAt ? wibTime(found.notice.reportedAt) : null,
      timeNote: null,
      status: "notice",
      note: "Menurut surat sanksi.",
    },
  ];
}

const stageOf = (state: StoredCase["state"]): CaseView["stage"] => {
  switch (state) {
    case "menulis":
    case "menunggu_persetujuan":
      return "draft";
    case "terkirim":
    case "dijawab":
      return "sent";
    case "dibatalkan":
      return "cancelled";
    default:
      return "open";
  }
};

export function caseView(found: StoredCase): CaseView {
  const { notice, rating, open_question: open } = found;
  const reading = found.state === "baru" || found.state === "membaca";
  return {
    id: found.id,
    stage: stageOf(found.state),
    reading,
    readyToCheck:
      stageOf(found.state) === "open" &&
      !reading &&
      !found.checked && found.evidence.every((e) => e.read_status !== "unread"),
    checked: found.checked,
    summary: notice && {
      accusation: notice.accusation,
      sanction: notice.sanction,
      orderCode: notice.orderCode ?? "Tidak terbaca",
      rules: found.rule_code
        ? (["ON-05", "ON-04"] as const).map((code) => ({ code, text: rules[code] }))
        : [],
      deadline: `${wibLongDate(found.deadline_at)}, ${wibTime(found.deadline_at)} WIB`,
    },
    rating: rating && {
      value: rating,
      name: ratingNames[rating],
      meaning: meanings[rating],
      gaps: found.checks
        .filter(({ result }) => result !== "met")
        .map(({ item, reason }) => ({ name: itemNames[item], reason })),
    },
    timeline: timelineOf(found),
    evidence: found.evidence.map((e) => {
      const label = sourceLabel(e.read_source);
      return {
        id: e.id,
        label: e.label,
        status: e.read_status,
        readBy:
          e.read_source === "mock"
            ? label
            : e.read_source && `${label ?? "Dibaca AI"} (${e.read_model})`,
        isNotice: e.kind === "notice",
        facts: e.facts.map((f) => ({
          id: f.id,
          text: f.statement,
          time:
            f.occurred_at &&
            (e.kind === "photo" ? photoTime(f.occurred_at) : `Jam ${wibTime(f.occurred_at)}`),
          unsure: f.confidence === "low",
        })),
      };
    }),
    question: open && { item: open.item, kind: open.kind, text: questionText(open.item, open.kind) },
    canUseSamplePhoto: hasLaterSample(found.scenario, found.evidence.map((e) => e.sha256)),
    steps: found.steps.map((step) => ({
      no: step.step_no,
      title: toolNames[step.tool] ?? step.tool,
      summary: step.summary,
      reason: step.reason,
      failed: step.status === "failed",
      decidedBy: decidedLabel(step),
    })),
  };
}
