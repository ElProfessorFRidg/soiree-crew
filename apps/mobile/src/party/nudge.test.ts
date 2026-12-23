import { describe, expect, it } from "vitest";
import { nudgeDue, type NudgeSituation } from "./nudge";
import { dareTime } from "./rules";

const at = (hour: number, minute = 0) => new Date(2026, 11, 19, hour, minute).getTime();
const base: NudgeSituation = { startsAt: at(21), arrivedAt: at(23, 30), lastLogAt: null, dismissedAt: null, now: at(23, 31) };

describe("the reminder to log a drink (QOL-32)", () => {
  it("counts from the arrival, not from the start of the party", () => {
    expect(nudgeDue(base)).toBe(false);
    expect(nudgeDue({ ...base, now: at(24, 46) })).toBe(true);
  });

  it("counts from the last thing logged once there is one", () => {
    expect(nudgeDue({ ...base, arrivedAt: at(21), lastLogAt: at(23), now: at(24) })).toBe(false);
    expect(nudgeDue({ ...base, arrivedAt: at(21), lastLogAt: at(23), now: at(24, 16) })).toBe(true);
  });

  it("never speaks to someone who is not there yet, a glass while getting ready included", () => {
    expect(nudgeDue({ ...base, arrivedAt: null, now: at(26) })).toBe(false);
    expect(nudgeDue({ ...base, arrivedAt: null, lastLogAt: at(20), now: at(26) })).toBe(false);
    expect(nudgeDue({ ...base, arrivedAt: null, lastLogAt: at(22), now: at(26) })).toBe(true);
  });

  it("stays quiet for a while once dismissed", () => {
    expect(nudgeDue({ ...base, now: at(26), dismissedAt: at(25) })).toBe(false);
    expect(nudgeDue({ ...base, now: at(26), dismissedAt: at(24, 29) })).toBe(true);
  });

  it("leaves a trip alone until something is logged that evening", () => {
    const breakfast = { ...base, trip: true, arrivedAt: at(18), now: at(33) };
    expect(nudgeDue(breakfast)).toBe(false);
    expect(nudgeDue({ ...breakfast, lastLogAt: at(31) })).toBe(true);
  });
});

describe("the dare of the night (JOY-12)", () => {
  it("is not for breakfast on a trip, nor for someone at home", () => {
    expect(dareTime("trip", false, 9, 6)).toBe(false);
    expect(dareTime("trip", false, 20, 6)).toBe(true);
    expect(dareTime("trip", false, 2, 6)).toBe(true);
    expect(dareTime("party", false, 15, 6)).toBe(true);
    expect(dareTime("party", true, 23, 6)).toBe(false);
  });
});
