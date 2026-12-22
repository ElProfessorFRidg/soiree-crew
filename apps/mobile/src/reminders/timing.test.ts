import { describe, expect, it } from "vitest";
import { limitWarningAt, nextWaterAt, settledWater, type WaterReminder } from "./timing";

const MIN = 60_000;
const evening = new Date(2026, 5, 20, 23, 0).getTime();

describe("the water reminder", () => {
  it("goes off for someone who opens the app every ten minutes", () => {
    const due = evening;
    let reminder: WaterReminder = { pendingAt: null, shownAt: null };
    const shown = new Set<number>();
    for (let now = evening + 5 * MIN; now < evening + 65 * MIN; now += 10 * MIN) {
      reminder = settledWater(reminder, now);
      if (reminder.shownAt !== null) shown.add(reminder.shownAt);
      reminder = { ...reminder, pendingAt: nextWaterAt(due, reminder, now) };
    }
    const times = [...shown];
    expect(times.length).toBeGreaterThanOrEqual(2);
    times.slice(1).forEach((at, i) => expect(at - times[i]!).toBeGreaterThanOrEqual(20 * MIN));
  });

  it("is not put off by a second look a few seconds later", () => {
    const pendingAt = evening + MIN;
    expect(nextWaterAt(evening - MIN, { pendingAt, shownAt: null }, evening + 30_000)).toBe(pendingAt);
  });

  it("moves later when water was just logged", () => {
    const due = evening + 60 * MIN;
    expect(nextWaterAt(due, { pendingAt: evening + MIN, shownAt: null }, evening)).toBe(due);
  });

  it("counts as shown only once its time has come", () => {
    const pending = { pendingAt: evening + MIN, shownAt: null };
    expect(settledWater(pending, evening)).toBe(pending);
    expect(settledWater(pending, evening + MIN)).toEqual({ pendingAt: null, shownAt: evening + MIN, ignored: 1 });
  });
});

describe("the warning before the personal limit", () => {
  const peak = { bac: 0.9, at: evening };

  it("goes out before a peak near or over the limit", () => {
    expect(limitWarningAt(peak, 0.9, null, evening - 60 * MIN)).toBe(evening - 15 * MIN);
    expect(limitWarningAt(peak, 0.9, null, evening - 5 * MIN)).toBe(evening - 4 * MIN);
    expect(limitWarningAt(peak, 1.2, null, evening - 60 * MIN)).toBeNull();
    expect(limitWarningAt(null, 0.9, null, evening)).toBeNull();
  });

  it("never speaks of a peak already passed", () => {
    expect(limitWarningAt(peak, 0.5, null, evening + 120 * MIN)).toBeNull();
    expect(limitWarningAt(peak, 0.5, null, evening - 30_000)).toBeNull();
  });

  it("goes out once a night, and again the next one", () => {
    const later = { bac: 1.1, at: evening + 90 * MIN };
    expect(limitWarningAt(later, 0.5, evening - 15 * MIN, evening + 10 * MIN)).toBeNull();
    expect(limitWarningAt(later, 0.5, evening - 24 * 60 * MIN, evening + 10 * MIN)).toBe(evening + 75 * MIN);
  });

  it("moves with the peak while it has not gone out", () => {
    const later = { bac: 1.1, at: evening + 90 * MIN };
    expect(limitWarningAt(later, 0.5, evening + 20 * MIN, evening + 10 * MIN)).toBe(evening + 75 * MIN);
  });
});
