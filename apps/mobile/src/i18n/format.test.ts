import { describe, expect, it } from "vitest";
import { formatDate, formatDayTime } from "./format";

const at = (day: number) => new Date(2026, 11, day, 21, 0).getTime();
const fr = { locale: "fr-FR", language: "fr" as const };

describe("calendar days in the user's words", () => {
  it("writes the first of the month the French way, and only that day", () => {
    expect(formatDate(at(1), fr, { day: "numeric", month: "long" })).toBe("1er décembre");
    expect(formatDate(at(1), fr, { weekday: "short", day: "numeric", month: "short", year: "numeric" })).toBe("mar. 1er déc. 2026");
    expect(formatDate(at(11), fr, { day: "numeric", month: "long" })).toBe("11 décembre");
    expect(formatDate(at(1), { locale: "it-IT" }, { day: "numeric", month: "long" })).toBe("1 dicembre");
    expect(formatDayTime(at(1), fr)).toBe("mardi 1er décembre, 21 h 00");
  });
});
