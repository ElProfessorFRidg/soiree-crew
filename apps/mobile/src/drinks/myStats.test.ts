import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DrinkEntry } from "@/sync/types";
import { myStats, nightsByWeek, statsFrom } from "./myStats";

const zone = process.env.TZ;
beforeEach(() => void (process.env.TZ = "Europe/Paris"));
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const beer = (consumedAt: Date) => ({ id: String(consumedAt), kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: consumedAt.getTime() }) as unknown as DrinkEntry;
const stats = (period: "30" | "90" | "365", to: Date, drinks: DrinkEntry[] = []) =>
  myStats(drinks, [], { from: statsFrom(period, to.getTime()), to: to.getTime(), family: "all", dayBoundaryHour: 6, bucket: period === "365" ? "month" : "week" });
const starts = (s: ReturnType<typeof stats>) => s.buckets.map((b) => new Date(b.start));

describe("the period of my figures (O-81)", () => {
  it("draws exactly 12 months, the first one whole", () => {
    const year = stats("365", new Date(2026, 11, 23, 20), [beer(new Date(2026, 0, 2, 21)), beer(new Date(2025, 11, 30, 21))]);
    expect(starts(year).map((d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`)).toEqual(Array.from({ length: 12 }, (_, i) => `2026-${i + 1}-1`));
    expect(year.buckets[0]!.count).toBe(1);
    expect(year.drinks).toBe(1);
  });

  it("starts 12 months on the 1st even late on the 31st", () => {
    expect(new Date(statsFrom("365", new Date(2026, 2, 31, 23).getTime()))).toEqual(new Date(2025, 3, 1));
  });

  it("starts 30 days on a Monday, so the first bar is a whole week and the bars add up to the total", () => {
    // 30 days before 27 December is a Friday, in the week of Monday 23 November.
    const drinks = [beer(new Date(2026, 10, 23, 21)), beer(new Date(2026, 10, 28, 21)), beer(new Date(2026, 11, 20, 21))];
    const month = stats("30", new Date(2026, 11, 27, 20), drinks);
    expect(starts(month)[0]).toEqual(new Date(2026, 10, 23));
    expect(month.drinks).toBe(3);
    expect(month.buckets.reduce((sum, b) => sum + b.count, 0)).toBe(3);
  });

  it("keeps every week on a Monday when the clocks change", () => {
    const quarter = starts(stats("90", new Date(2026, 11, 23, 20)));
    expect(quarter.every((d) => d.getDay() === 1 && d.getHours() === 0)).toBe(true);
  });
});

describe("the year in squares", () => {
  it("puts each night in its own calendar week, after midnight included", () => {
    // Friday 18, then Tuesday 22 December 2026: four days apart, two weeks.
    const drinks = [beer(new Date(2026, 11, 18, 22)), beer(new Date(2026, 11, 22, 21)), beer(new Date(2026, 11, 14, 1))];
    const { crew, solo } = nightsByWeek(drinks, new Date(2026, 11, 22, 23).getTime(), 6, null, 4);
    // Monday 14 at 1 am is still Sunday's night.
    expect(crew).toEqual([0, 1, 1, 1]);
    expect(solo).toEqual([0, 0, 0, 0]);
    expect(nightsByWeek(drinks, new Date(2026, 11, 22, 23).getTime(), 6, new Set(["2026-12-22"]), 1)).toEqual({ crew: [1], solo: [0] });
  });
});
