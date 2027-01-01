// Finds words about leaving food, in formal Indonesian and in chat spelling.
// A prefix can replace the first letter: titip, menitipkan, nitip.

const any = (...forms: string[]) => new RegExp(`^(?:${forms.join("|")})$`);

const LEFT = any("(?:di|ke|ter)?(?:titip|titp|ttip)\\w*", "ditip(?:kan|in|kn)", "(?:me)?nitip\\w*");
const HANDED = any(
  "(?:di|ter)?serah(?:kan|in|kn|kannya)?", "(?:me)?nyerah(?:kan|in|kn|kannya)",
  "(?:di)?tar(?:uh|oh|o)(?:kan|in|nya)?", "(?:me)?nar(?:uh|oh|o)(?:kan|in|nya)?",
  "(?:di)?letak(?:kan|in|kn)", "meletak?kan", "(?:nge)?letakin",
  "(?:di|ter)?simp[ae]n(?:kan|in)?", "(?:me)?nyimp[ae]n(?:kan|in)?",
  "(?:di)?tinggal(?:kan|in)", "(?:me)?ninggal(?:kan|in)",
);
const DELIVERED = any("(?:di|ter)?ant[ae]r(?:kan|in|kn|kannya)?", "(?:me)?ngant[ae]r(?:kan|in|kn|kannya)?");
const GIVEN = any("(?:di)?kasih(?:kan|in)?", "ngasih(?:kan|in)?");
const DESK = any(
  "(?:satpam|security|securiti|sekuriti|sekurity|scurity|keamanan|posjaga|frontdesk|resepsionis|resepsionist|receptionist)(?:nya)?",
);

const NOT = any(
  "tidak", "tdk", "tak", "g", "ga", "gk", "gak", "kagak", "kaga", "ng?gak?", "eng?gak?", "ndak",
  "belum", "belom", "blm", "blom", "bukan", "bkn", "jangan", "jgn", "batal", "gagal", "lupa", "tanpa",
);
const PRONOUN = any("saya", "sya", "sy", "aku", "ak", "gw", "gue", "gua", "kami", "kita");
/** Words that may stand between "tidak" and the word it refuses. */
const BETWEEN = any(
  "bisa", "bs", "boleh", "dapat", "mau", "sempa?[et]t", "pernah", "akan", "usah", "perlu",
  "sudah", "udah", "sdh", "udh", "langsung", "yang", "yg", "itu", "ini", "di", "ke", "pada", "kepada",
  "(?:makanan|makann|makan|pesanan|orderan|barang|paket)(?:nya)?",
  "terlihat", "kelihatan", "tampak", "nampak",
);
const AT_DESK = any("pak", "bu", "mas", "petugas", "meja", "pos", "bagian");
const ABSENT = any("ada", "mau", "bisa", "boleh", "terlihat", "kelihatan", "tampak", "nampak");
const BREAK = "|";

/** Punctuation and words such as "tapi" start a new thought, so a "tidak" before them stays there. */
function tokensOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\bpos(t)? (pen)?jaga(an)?(nya)?\b/g, "posjaga")
    .replace(/\bfront[ -]desk\b/g, "frontdesk")
    .replace(/[.,;:!?()|\n]+/g, " | ")
    .replace(/\b(tapi|tp|tetapi|namun|melainkan|makanya|akhirnya|terus|trus|lalu|karena|krn|soalnya|sehingga)\b/g, " | ")
    .replace(/[^\p{L}\p{N}|]+/gu, " ")
    .trim()
    .split(" ");
}

const isHandover = (word: string) => LEFT.test(word) || HANDED.test(word);

/** True for "tidak saya titipkan". False for "tidak diangkat, saya titipkan". */
function isRefused(tokens: string[], index: number): boolean {
  const aboutDesk = DESK.test(tokens[index]);
  for (let i = index - 1; i >= 0 && tokens[i] !== BREAK; i--) {
    const word = tokens[i];
    // "tidak lupa saya titipkan" is not a refusal.
    if (NOT.test(word)) return !(i > 0 && NOT.test(tokens[i - 1]));
    const passes =
      PRONOUN.test(word) ||
      BETWEEN.test(word) ||
      // "gak jadi titip" refuses, "gak bisa naik jadi saya titip" does not.
      (word === "jadi" && i > 0 && NOT.test(tokens[i - 1])) ||
      // "tidak ada satpam" refuses, "kalau gak ada saya titip" does not.
      (word === "ada" && !PRONOUN.test(tokens[i + 1])) ||
      (aboutDesk && (AT_DESK.test(word) || isHandover(word) || DELIVERED.test(word) || GIVEN.test(word)));
    if (!passes) return false;
  }
  return false;
}

/** "satpam tidak ada" */
const isAbsent = (tokens: string[], index: number) =>
  NOT.test(tokens[index + 1] ?? "") && ABSENT.test(tokens[index + 2] ?? "");

/** The security desk or reception is named, and the text does not say it is missing. */
export function mentionsDesk(text: string): boolean {
  const tokens = tokensOf(text);
  return tokens.some((word, i) => DESK.test(word) && !isRefused(tokens, i) && !isAbsent(tokens, i));
}

/**
 * Does the text say that the food was left with someone? The last clear statement
 * decides. Null when the text says nothing about it.
 */
export function saysFoodWasLeft(text: string): boolean | null {
  const tokens = tokensOf(text);
  let said: boolean | null = null;
  let refused = false;
  tokens.forEach((word, i) => {
    if (LEFT.test(word)) {
      refused = isRefused(tokens, i);
      said = !refused;
    } else if (HANDED.test(word)) {
      refused = isRefused(tokens, i);
      if (refused) said = false;
    } else if (DESK.test(word)) {
      // After "tidak saya titipkan", naming the desk alone does not prove a handover.
      if (!refused && !isRefused(tokens, i) && !isAbsent(tokens, i)) said = true;
      else said ??= false;
    }
  });
  return said;
}

/** The food is said to be left, put or handed over somewhere. */
export function saysHandover(text: string): boolean {
  const tokens = tokensOf(text);
  return tokens.some((word, i) => isHandover(word) && !isRefused(tokens, i)) || mentionsDesk(text);
}

/** Any word about a handover, refused or not. For checks that must be strict. */
export const namesHandover = (text: string) =>
  tokensOf(text).some((word) => isHandover(word) || DESK.test(word) || word === "tinggal");

/** "sudah saya antar", "telah diserahkan": a claim that the food did arrive. */
export function claimsDelivery(text: string): boolean {
  const tokens = tokensOf(text);
  return tokens.some((word, i) => {
    if (!isHandover(word) && !DELIVERED.test(word)) return false;
    let before = i - 1;
    while (before >= 0 && PRONOUN.test(tokens[before])) before--;
    return /^(sudah|udah|sdh|udh|telah)$/.test(tokens[before] ?? "") && !isRefused(tokens, i);
  });
}
