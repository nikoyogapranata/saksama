import { describe, expect, it } from "vitest";
import { appealDeadline, canStillAppeal } from "@/lib/deadline";

const sanctionedAt = new Date("2027-01-01T13:10:00+07:00");

describe("appeal deadline", () => {
  it("is 14 days after the sanction", () => {
    expect(appealDeadline(sanctionedAt)).toEqual(new Date("2027-01-15T13:10:00+07:00"));
  });

  it("still accepts the exact deadline", () => {
    expect(canStillAppeal(sanctionedAt, new Date("2027-01-15T13:10:00+07:00"))).toBe(true);
  });

  it("refuses one millisecond later", () => {
    expect(canStillAppeal(sanctionedAt, new Date("2027-01-15T13:10:00.001+07:00"))).toBe(false);
  });
});
