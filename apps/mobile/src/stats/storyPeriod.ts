import { phoneClock } from "@/drinks/evening";

/** N-15: which months and years the crew's story offers today. Pure, so New Year's Eve is tested in December. */

export type StoryChoice = "thisMonth" | "lastMonth" | "thisYear" | "lastYear";

export interface StoryPeriod {
  choice: StoryChoice;
  period: "month" | "year";
  /** "2026-12" or "2026", as the server reads it. */
  key: string;
}

/** The first days of a month have next to nothing to tell: the story opens on the month before. */
const FIRST_WEEK_DAYS = 7;
/** The year that just ended stays on offer until the end of February. */
const LAST_YEAR_UNTIL_MONTH = 2;

/** The evening decides, not the calendar (QOL-02): at 1 am on 1 January the year is not over yet. */
export function storyPeriods(now: number, dayBoundaryHour: number): { periods: StoryPeriod[]; opensOn: StoryChoice } {
  const [year, month, day] = phoneClock(dayBoundaryHour).keyOf(now).split("-").map(Number) as [number, number, number];
  const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  return {
    periods: [
      { choice: "thisMonth", period: "month", key: monthKey(year, month) },
      { choice: "lastMonth", period: "month", key: month === 1 ? monthKey(year - 1, 12) : monthKey(year, month - 1) },
      month <= LAST_YEAR_UNTIL_MONTH ? { choice: "lastYear", period: "year", key: String(year - 1) } : { choice: "thisYear", period: "year", key: String(year) },
    ],
    opensOn: day <= FIRST_WEEK_DAYS ? "lastMonth" : "thisMonth",
  };
}
