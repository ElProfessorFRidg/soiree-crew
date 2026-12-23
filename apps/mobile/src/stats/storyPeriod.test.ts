import { describe, expect, it } from "vitest";
import { storyPeriods } from "./storyPeriod";

/** The phone's own clock, as the person reads it. */
const at = (year: number, month: number, day: number, hour: number) => new Date(year, month - 1, day, hour).getTime();
const story = (now: number, boundary = 6) => {
  const { periods, opensOn } = storyPeriods(now, boundary);
  return { opensOn, ...Object.fromEntries(periods.map((p) => [p.choice, p.key])) };
};

describe("the months and years the crew's story offers (N-15)", () => {
  it("is still December and 2026 at 1 am on 1 January, while the party goes on", () => {
    expect(story(at(2027, 1, 1, 1))).toEqual({ opensOn: "thisMonth", thisMonth: "2026-12", lastMonth: "2026-11", thisYear: "2026" });
  });

  it("offers the year that just ended from the morning of 1 January to the end of February", () => {
    const january = { thisMonth: "2027-01", lastMonth: "2026-12", lastYear: "2026" };
    expect(story(at(2027, 1, 1, 14))).toEqual({ opensOn: "lastMonth", ...january });
    expect(story(at(2027, 1, 5, 20))).toEqual({ opensOn: "lastMonth", ...january });
    expect(story(at(2027, 1, 20, 20))).toEqual({ opensOn: "thisMonth", ...january });
    expect(story(at(2027, 2, 28, 20))).toEqual({ opensOn: "thisMonth", thisMonth: "2027-02", lastMonth: "2027-01", lastYear: "2026" });
  });

  it("goes back to the current year on 1 March, open on February", () => {
    expect(story(at(2027, 3, 1, 12))).toEqual({ opensOn: "lastMonth", thisMonth: "2027-03", lastMonth: "2027-02", thisYear: "2027" });
  });

  it("opens on the current month from the 8th", () => {
    expect(story(at(2026, 12, 7, 20)).opensOn).toBe("lastMonth");
    expect(story(at(2026, 12, 8, 5)).opensOn).toBe("lastMonth");
    expect(story(at(2026, 12, 8, 20)).opensOn).toBe("thisMonth");
  });

  it("says whether each key is a month or a year", () => {
    expect(storyPeriods(at(2026, 12, 23, 20), 6).periods.map((p) => p.period)).toEqual(["month", "month", "year"]);
  });
});
