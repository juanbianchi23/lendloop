import { describe, expect, it } from "vitest";
import {
  assertDateRange,
  daysOverdue,
  formatRelativeTime,
  isIsoDate,
  rangesOverlap,
} from "../convex/lib/dates";

describe("date helpers", () => {
  it("accepts real calendar dates", () => {
    expect(isIsoDate("2026-12-30")).toBe(true);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("30-12-2026")).toBe(false);
  });

  it("rejects inverted ranges", () => {
    expect(() => assertDateRange("2026-12-31", "2026-12-30")).toThrow(
      /return date/,
    );
  });

  it("detects overlapping loan windows", () => {
    expect(rangesOverlap("2026-12-01", "2026-12-05", "2026-12-05", "2026-12-08")).toBe(
      true,
    );
    expect(rangesOverlap("2026-12-01", "2026-12-03", "2026-12-04", "2026-12-08")).toBe(
      false,
    );
  });

  it("counts overdue days", () => {
    expect(daysOverdue("2026-12-28", "2026-12-30")).toBe(2);
    expect(daysOverdue("2026-12-30", "2026-12-30")).toBe(0);
  });

  it("formats reminder recency", () => {
    const now = Date.parse("2026-12-30T12:00:00.000Z");
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe("2 days ago");
  });
});
