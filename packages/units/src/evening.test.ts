import { describe, expect, it } from "vitest";
import { eveningsOf, nightKey, runStart, type NightClock } from "./index";

const clock = (boundary = 6): NightClock => ({
  keyOf: (at) => nightKey(at, 0, boundary),
  hourOf: (at) => new Date(at).getUTCHours(),
});
const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 11, day, hour, minute);

describe("one night out is one evening (QOL-02)", () => {
  it("keeps an after-party that runs past the day boundary in the night before", () => {
    const times = [at(18, 22), at(19, 1), at(19, 4, 30), at(19, 6, 20), at(19, 9)];
    const evening = eveningsOf(times, clock());
    expect(times.map(evening)).toEqual(Array(5).fill("2026-12-18"));
    // Now, a little after the last glass, is still that night; four hours later it is a new day.
    expect(evening(at(19, 10))).toBe("2026-12-18");
    expect(evening(at(19, 13, 1))).toBe("2026-12-19");
  });

  it("starts a new evening after a break of four hours", () => {
    const evening = eveningsOf([at(18, 23), at(19, 2), at(19, 6, 5)], clock());
    expect(evening(at(19, 6, 5))).toBe("2026-12-19");
    expect(evening(at(19, 6, 0) - 1)).toBe("2026-12-18");
  });

  it("starts a new day at noon even when nobody stopped", () => {
    const times = Array.from({ length: 15 }, (_, i) => at(18, 22) + i * 2 * 3_600_000);
    const keys = times.map(eveningsOf(times, clock()));
    expect(new Set(keys)).toEqual(new Set(["2026-12-18", "2026-12-19"]));
    expect(keys[times.findIndex((t) => t === at(19, 10))]).toBe("2026-12-18");
    expect(keys[times.findIndex((t) => t === at(19, 12))]).toBe("2026-12-19");
  });

  it("is the plain night key without any drink, and never moves a morning glass taken alone", () => {
    expect(eveningsOf([], clock())(at(19, 3))).toBe("2026-12-18");
    expect(eveningsOf([at(19, 7)], clock())(at(19, 7))).toBe("2026-12-19");
  });

  it("finds where the drinks of the moment began", () => {
    expect(runStart([at(18, 12, 30), at(18, 21), at(18, 23)], at(18, 23, 30))).toBe(at(18, 21));
    expect(runStart([at(18, 12, 30)], at(18, 23))).toBeNull();
    expect(runStart([], at(18, 23))).toBeNull();
  });
});
