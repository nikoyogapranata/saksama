const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A time as shown on a screen: "12.04" or "12:04". */
export const clockTimePattern = /^([01]?\d|2[0-3])[.:]([0-5]\d)$/;

/** The calendar date in WIB (UTC+7, no daylight saving), as YYYY-MM-DD. */
export function wibDate(now: Date, daysAgo = 0): string {
  return new Date(now.getTime() + 7 * HOUR_MS - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

const wib = (iso: string) => new Date(Date.parse(iso) + 7 * HOUR_MS);
const months = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** The clock time in WIB, such as "12.36". */
export const wibTime = (iso: string) => wib(iso).toISOString().slice(11, 16).replace(":", ".");

/** The date in WIB, such as "15 Januari 2027". */
export function wibLongDate(iso: string): string {
  const date = wib(iso);
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Joins a WIB date with a time seen in an image. Returns ISO 8601 with offset. */
export function atWib(date: string, time: string): string {
  const match = clockTimePattern.exec(time);
  const iso = match && `${date}T${match[1].padStart(2, "0")}:${match[2]}:00+07:00`;
  if (!iso || Number.isNaN(Date.parse(iso))) throw new Error("Invalid WIB date or time");
  return iso;
}
