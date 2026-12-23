import { describe, expect, it } from "vitest";
import type { Stop } from "@/server/crewData";
import { nextStop, onTheNight, proposedAt, stopWindow } from "./stops";

const at = (day: number, hour: number, minutes = 0) => new Date(2026, 10, day, hour, minutes).getTime();
const party = { startsAt: at(6, 21), endsAt: at(7, 4) };
const stop = (id: string, time: number, movedAt: number | null = null): Stop => ({ id, createdBy: null, name: id, at: time, movedAt });

describe("the plan of a night (N-43)", () => {
  it("shows the stop everyone goes to next", () => {
    const plan = [stop("home", at(6, 21)), stop("bar", at(6, 23)), stop("club", at(7, 1))];
    expect(nextStop(plan, at(6, 20))?.id).toBe("home");
    // Nobody announced the first one: an hour in, that is where everyone already is.
    expect(nextStop(plan, at(6, 22))?.id).toBe("bar");
    // Late for the bar is still "to the bar", until the signal is given.
    expect(nextStop(plan, at(6, 23, 30))?.id).toBe("bar");
    expect(nextStop([plan[0]!, stop("bar", at(6, 23), at(6, 23, 10)), plan[2]!], at(6, 23, 30))?.id).toBe("club");
    // The last one waits, however late.
    expect(nextStop(plan, at(7, 3))?.id).toBe("club");
    expect(nextStop(plan.map((s) => ({ ...s, movedAt: at(7, 1) })), at(7, 3))).toBeNull();
    expect(nextStop([], at(6, 22))).toBeNull();
  });

  it("proposes two hours after the last stop, never in the past nor past the end", () => {
    expect(proposedAt([], party, at(6, 12))).toBe(at(6, 21));
    expect(proposedAt([stop("bar", at(6, 23))], party, at(6, 22))).toBe(at(7, 1));
    expect(proposedAt([stop("bar", at(6, 22))], party, at(7, 2, 5))).toBe(at(7, 2, 30));
    expect(proposedAt([stop("late", at(7, 9, 30))], party, at(7, 5))).toBe(stopWindow(party).max);
  });

  it("puts an hour picked on the wheel on the right side of midnight", () => {
    // 1 o'clock picked while the field said 23:00 the evening before.
    expect(onTheNight(at(6, 1), at(6, 23), party)).toBe(at(7, 1));
    expect(onTheNight(at(7, 22), at(7, 1), party)).toBe(at(6, 22));
    // Noon is not in this night: the closest end of it.
    expect(onTheNight(at(6, 12), at(6, 23), party)).toBe(stopWindow(party).min);
  });
});
