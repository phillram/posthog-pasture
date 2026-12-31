import { describe, expect, it } from "vitest";
import { busyMoment, dayVolume, localHour } from "./traffic";

const DAY_MS = 86_400_000;
const FROM = Date.UTC(2026, 5, 9);

describe("busyMoment", () => {
  it.each(["America/Chicago", "Asia/Tokyo"])("puts most visits in the daytime of %s", (timeZone) => {
    const hours = Array.from({ length: 2000 }, () => localHour(busyMoment(FROM, FROM + DAY_MS, timeZone), timeZone));
    const share = (from: number, to: number) => hours.filter((h) => h >= from && h < to).length / hours.length;
    expect(share(9, 23)).toBeGreaterThan(0.75);
    expect(share(0, 6)).toBeLessThan(0.08);
  });

  it("stays inside a window that falls in the night", () => {
    for (let i = 0; i < 200; i++) {
      const at = busyMoment(FROM + 3 * 3_600_000, FROM + 5 * 3_600_000, "UTC");
      expect(at).toBeGreaterThanOrEqual(FROM + 3 * 3_600_000);
      expect(at).toBeLessThanOrEqual(FROM + 5 * 3_600_000);
    }
  });
});

describe("dayVolume", () => {
  it("grows from 2027 and levels off", () => {
    // Averages of whole weeks, so weekdays and single busy days don't decide it.
    const average = (start: number) => Array.from({ length: 56 }, (_, i) => dayVolume(start / DAY_MS + i)).reduce((a, b) => a + b) / 56;
    expect(average(Date.UTC(2027, 6, 1))).toBeGreaterThan(average(Date.UTC(2026, 9, 1)) * 1.2);
    expect(average(Date.UTC(2035, 0, 1))).toBeLessThan(2);
  });
});
