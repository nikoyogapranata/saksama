import type { Fact, Rating } from "./schemas";
import { mentionsDesk, saysFoodWasLeft } from "./words";

// SPEC section 7. Plain code decides what the evidence proves, never AI.
// The reasons below never quote evidence, so they are safe to show to the AI.

export const itemIds = ["R1", "R2", "R3", "R4", "R5", "R6"] as const;
/** V1 is not on the checklist. It exists only when evidence may hold a confession. */
export const checkIds = [...itemIds, "V1"] as const;
export type CheckId = (typeof checkIds)[number];
export const checkResults = ["met", "missing", "unverified", "conflict"] as const;
export type CheckResult = (typeof checkResults)[number];
export type Check = {
  item: CheckId;
  result: CheckResult;
  reason: string;
  evidenceIds: string[];
};

export type CheckedFact = Omit<Fact, "occurredAt"> & {
  evidenceId: string;
  /** What kind of image it is: order, location, call_log, photo, chat or other. */
  kind: string;
  occurredAt: string | null;
};
export type Answer = { item: string; choice: "none" | "text" | "yes" | "no" };
export type CaseFacts = {
  orderCode: string | null;
  /** When the customer reported the order. */
  reportedAt: string | null;
  facts: CheckedFact[];
  answers: Answer[];
};

type Verdict = [CheckResult, string];

const words = (text: string | null) =>
  (text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const at = (fact: CheckedFact) => (fact.occurredAt === null ? null : Date.parse(fact.occurredAt));
const isBefore = (fact: CheckedFact, other: CheckedFact | undefined) => {
  const [a, b] = [at(fact), other ? at(other) : null];
  return a !== null && b !== null && a < b;
};

const mentionsSecurity = (fact: CheckedFact) =>
  [fact.statement, fact.sourceText, fact.place].some((text) => text !== null && mentionsDesk(text));
/** The driver's own words decide. The AI's summary counts only when they say nothing about it. */
const saysWhereFoodIs = (fact: CheckedFact) =>
  saysFoodWasLeft(fact.sourceText ?? "") ??
  saysFoodWasLeft(fact.statement) ??
  mentionsDesk(fact.place ?? "");

/**
 * The destination's name, as written on the order screen. It tells us which
 * building to look for. It never proves where the food was left.
 */
export function destinationOf(facts: CheckedFact[]): string | null {
  return facts.find((f) => f.kind === "order" && f.type === "other" && f.place)?.place ?? null;
}

function samePlace(place: string, destination: string): "same" | "unclear" | "different" {
  const [a, b] = [words(place), words(destination)];
  if (` ${a} `.includes(` ${b} `)) return "same";
  return a === "" || ` ${b} `.includes(` ${a} `) ? "unclear" : "different";
}

/** R5: one photo must show the building's name and the security desk together. */
export function buildingInPhoto(
  photo: CheckedFact[],
  destination: string | null,
): Verdict | null {
  const names = photo.filter((f) => f.kind === "photo" && f.type === "place" && f.place);
  if (names.length === 0) return null;
  if (!destination) return ["unverified", "Nama gedung tujuan belum diketahui dari riwayat pesanan."];
  const clear = names.filter((f) => f.confidence !== "low");
  const results = clear.map((f) => samePlace(f.place!, destination));
  if (!results.includes("same")) {
    return results.includes("different")
      ? ["conflict", "Nama gedung di foto berbeda dari tujuan pesanan."]
      : ["unverified", "Nama gedung di foto belum terbaca jelas."];
  }
  if (!photo.some((f) => f.confidence !== "low" && mentionsSecurity(f))) {
    return ["unverified", "Foto menunjukkan nama gedung, tapi meja satpam tidak terlihat di foto yang sama."];
  }
  return ["met", "Satu foto menunjukkan nama gedung tujuan dan meja satpam."];
}

/**
 * The facts do not say who wrote a chat message. But the reader lists every
 * message sent by the driver as a "message" fact. So the driver wrote the
 * confession himself only if its text is part of one of those messages.
 */
function writtenByDriver(admission: CheckedFact, facts: CheckedFact[]): boolean {
  const text = words(admission.sourceText);
  return (
    text.length >= 8 &&
    facts.some(
      (f) =>
        f.evidenceId === admission.evidenceId &&
        f.type === "message" &&
        f.confidence === "high" &&
        ` ${words(f.sourceText)} `.includes(` ${text} `),
    )
  );
}

function checkAdmission({ facts, answers }: CaseFacts): Check | null {
  const admissions = facts.filter(({ type }) => type === "admission");
  if (admissions.length === 0) return null;
  const check = (result: CheckResult, reason: string, from = admissions): Check => ({
    item: "V1",
    result,
    reason,
    evidenceIds: [...new Set(from.map(({ evidenceId }) => evidenceId))],
  });

  const own = admissions.filter(
    (f) => f.kind === "chat" && f.confidence === "high" && writtenByDriver(f, facts),
  );
  if (own.length > 0) {
    return check("conflict", "Di chat, kamu menulis sendiri bahwa aturan dilanggar.", own);
  }
  const answer = answers.find(({ item }) => item === "V1")?.choice;
  if (answer === "yes") return check("conflict", "Kamu membenarkan isi pesan di bukti.");
  if (answer === "no") {
    return check("unverified", "Kamu menjawab bahwa ini bukan pengakuanmu. Bukti belum bisa memastikannya.");
  }
  return check("unverified", "Ada tulisan yang mirip pengakuan. Belum jelas siapa penulisnya atau apa maksudnya.");
}

const rank: CheckResult[] = ["conflict", "met", "unverified", "missing"];

/** Checks R1 to R6, and V1 when needed. */
export function checkEvidence(input: CaseFacts): Check[] {
  const { orderCode, facts } = input;
  const destination = destinationOf(facts);
  const otherOrder = (f: CheckedFact) =>
    f.orderCode !== null && orderCode !== null && words(f.orderCode) !== words(orderCode);
  const ofType = (type: Fact["type"], kind?: string) =>
    facts.filter((f) => f.type === type && (!kind || f.kind === kind));
  const ownFact = (type: Fact["type"], kind?: string) =>
    ofType(type, kind).find((f) => f.confidence !== "low" && !otherOrder(f) && at(f) !== null);
  const pickup = ownFact("pickup");
  const arrival = ownFact("arrival");
  const handover = ownFact("handover", "photo");
  const report = input.reportedAt === null ? null : Date.parse(input.reportedAt);

  /** Judges every fact that could prove an item. One conflict is enough to spoil it. */
  function judge(
    item: CheckId,
    candidates: CheckedFact[],
    missing: string,
    verdict: (fact: CheckedFact) => Verdict,
  ): Check {
    const own = candidates.filter((f) => !otherOrder(f));
    if (own.length === 0) {
      return candidates.length === 0
        ? { item, result: "missing", reason: missing, evidenceIds: [] }
        : {
            item,
            result: "conflict",
            reason: "Nomor pesanan di bukti berbeda dari surat sanksi.",
            evidenceIds: [...new Set(candidates.map((f) => f.evidenceId))],
          };
    }
    const judged = own.map((fact) => {
      const [result, reason]: Verdict =
        fact.confidence === "low"
          ? ["unverified", "Buktinya ada, tapi sulit dibaca."]
          : at(fact) === null
            ? ["unverified", "Jamnya tidak terlihat di bukti."]
            : report !== null && at(fact)! > report
              ? ["conflict", "Jam di bukti lebih lambat dari laporan pelanggan."]
              : verdict(fact);
      return { fact, result, reason };
    });
    const best = judged.sort((a, b) => rank.indexOf(a.result) - rank.indexOf(b.result))[0];
    const same = judged.filter(({ result }) => result === best.result);
    return {
      item,
      result: best.result,
      reason: best.reason,
      evidenceIds: [...new Set(same.map(({ fact }) => fact.evidenceId))],
    };
  }

  const beforePickup: Verdict = ["conflict", "Jam di bukti lebih awal dari jam makanan diambil."];

  const r1 = judge("R1", ofType("pickup"), "Belum ada bukti makanan diambil.", (f) =>
    f.orderCode === null || orderCode === null
      ? ["unverified", "Nomor pesanan tidak terlihat di bukti."]
      : ["met", "Riwayat menunjukkan pesanan ini diambil."],
  );

  const r2 = judge("R2", ofType("arrival"), "Belum ada bukti kamu sampai di tujuan.", (f) => {
    if (isBefore(f, pickup)) return beforePickup;
    if (!f.place || !destination) return ["unverified", "Tempat kamu sampai belum jelas."];
    const place = samePlace(f.place, destination);
    if (place === "different") return ["conflict", "Tempat kamu sampai berbeda dari tujuan pesanan."];
    return place === "same"
      ? ["met", "Riwayat lokasi menunjukkan kamu sampai di tujuan."]
      : ["unverified", "Tempat kamu sampai belum jelas."];
  });

  const r3 = judge("R3", ofType("contact"), "Belum ada bukti kamu menghubungi pelanggan.", (f) => {
    if (isBefore(f, pickup)) return beforePickup;
    return handover && isBefore(handover, f)
      ? ["missing", "Panggilan baru dilakukan setelah makanan dititipkan."]
      : ["met", "Kamu menghubungi pelanggan sebelum menitipkan makanan."];
  });

  const r4 = judge("R4", ofType("handover", "photo"), "Belum ada foto makanan diserahkan atau dititipkan.", (f) => {
    if (isBefore(f, pickup)) return beforePickup;
    if (isBefore(f, arrival)) return ["conflict", "Jam di foto lebih awal dari jam kamu sampai."];
    return ["met", "Foto menunjukkan makanan dititipkan."];
  });

  const r6 = judge("R6", ofType("message"), "Belum ada bukti pelanggan diberi tahu.", (f) => {
    if (isBefore(f, pickup)) return beforePickup;
    if (!saysWhereFoodIs(f)) return ["unverified", "Pesanmu belum menyebut makanan dititipkan di mana."];
    return isBefore(f, handover)
      ? ["unverified", "Pesan dikirim sebelum makanan dititipkan."]
      : ["met", "Kamu memberi tahu pelanggan lewat chat."];
  });

  // R5 looks at whole photos. The order and location screens also name the
  // destination, but that does not show where the food was left.
  const photos = [...new Set(facts.filter((f) => f.kind === "photo").map((f) => f.evidenceId))]
    .map((id) => ({ id, verdict: buildingInPhoto(facts.filter((f) => f.evidenceId === id), destination) }))
    .filter((p): p is { id: string; verdict: Verdict } => p.verdict !== null)
    .sort((a, b) => rank.indexOf(a.verdict[0]) - rank.indexOf(b.verdict[0]));
  const r5: Check = photos.length
    ? { item: "R5", result: photos[0].verdict[0], reason: photos[0].verdict[1], evidenceIds: [photos[0].id] }
    : { item: "R5", result: "missing", reason: "Belum ada foto yang menunjukkan nama gedung.", evidenceIds: [] };

  const admission = checkAdmission(input);
  return [r1, r2, r3, r4, r5, r6, ...(admission ? [admission] : [])];
}

/** "Kuat" means the evidence is complete. It does not predict the answer. */
export function rate(checks: Check[]): Rating {
  if (checks.some(({ item, result }) => item === "V1" && result === "conflict")) return "lemah";
  const complete = itemIds.every((id) => checks.find(({ item }) => item === id)?.result === "met");
  return complete && checks.every(({ result }) => result === "met") ? "kuat" : "belum_jelas";
}
