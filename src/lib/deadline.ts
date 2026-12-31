import { APPEAL_WINDOW_DAYS } from "@/data/rulebook";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rule ON-02. WIB has no daylight saving, so one day is always 24 hours. */
export function appealDeadline(sanctionedAt: Date): Date {
  return new Date(sanctionedAt.getTime() + APPEAL_WINDOW_DAYS * DAY_MS);
}

/** The exact deadline still counts as on time. */
export function canStillAppeal(sanctionedAt: Date, now: Date): boolean {
  return now.getTime() <= appealDeadline(sanctionedAt).getTime();
}
