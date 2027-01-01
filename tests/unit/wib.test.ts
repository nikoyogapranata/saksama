import { describe, expect, it } from "vitest";
import { appealDeadline } from "@/lib/deadline";
import { sampleCaseDates } from "@/lib/sample-case";
import { atWib, wibDate, wibLongDate, wibTime } from "@/lib/wib";

describe("WIB dates", () => {
  it("changes day at midnight in WIB, not in UTC", () => {
    expect(wibDate(new Date("2026-12-31T16:59:59Z"))).toBe("2026-12-31");
    expect(wibDate(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
  });

  it("counts days back over a new year", () => {
    expect(wibDate(new Date("2027-01-01T05:00:00Z"), 2)).toBe("2026-12-30");
  });

  it.each(["12.04", "12:04"])("joins a date with %s", (time) => {
    expect(atWib("2026-12-30", time)).toBe("2026-12-30T12:04:00+07:00");
  });

  it("pads a short hour", () => {
    expect(atWib("2026-12-30", "9.00")).toBe("2026-12-30T09:00:00+07:00");
  });

  it.each(["24.00", "12.60", "12", "12.04 WIB", ""])("refuses %j", (time) => {
    expect(() => atWib("2026-12-30", time)).toThrow();
  });

  it("refuses a bad date", () => {
    expect(() => atWib("2026-13-40", "12.04")).toThrow();
  });
});

describe("sample case dates", () => {
  const timing = { orderDaysAgo: 2, sanctionDaysAgo: 1, sanctionTime: "09.00" };

  it("puts the order two days ago and the sanction yesterday at 09.00 WIB", () => {
    const dates = sampleCaseDates(timing, new Date("2027-01-04T10:00:00+07:00"));
    expect(dates.orderDate).toBe("2027-01-02");
    expect(dates.sanctionDate).toBe("2027-01-03");
    expect(dates.sanctionedAt.toISOString()).toBe("2027-01-03T02:00:00.000Z");
  });

  it("counts the deadline from the sanction, not from the report", () => {
    const { sanctionedAt } = sampleCaseDates(timing, new Date("2027-01-04T10:00:00+07:00"));
    expect(appealDeadline(sanctionedAt)).toEqual(new Date("2027-01-17T09:00:00+07:00"));
  });
});

describe("showing WIB", () => {
  it("shows the time and date in WIB, whatever the stored offset", () => {
    expect(wibTime("2027-01-02T05:36:00+00:00")).toBe("12.36");
    expect(wibLongDate("2027-01-14T17:00:00Z")).toBe("15 Januari 2027");
    expect(wibLongDate("2026-12-31T16:59:00Z")).toBe("31 Desember 2026");
  });
});
