import { describe, expect, it } from "vitest";
import { pourOf, type PourContext } from "./pour";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Friday 6 November 2026, 20:00 local time.
const NOW = new Date(2026, 10, 6, 20, 0).getTime();
const pint = { presetId: "m-pint", kind: "pint" as const, volumeMl: 500, abv: 0.05 };
const shot = { presetId: "m-shot", kind: "shot" as const, volumeMl: 30, abv: 0.4 };
const soft = { presetId: "m-soft", kind: "soft" as const, volumeMl: 330, abv: 0 };
let n = 0;
const at = <D extends object>(drink: D, consumedAt: number) => ({ ...drink, id: `d${++n}`, consumedAt });
const base: PourContext = { now: NOW, drinks: [], venues: {}, hidden: [], venueId: null, houseAbv: null, driving: false, unitSystem: "metric", dayBoundaryHour: 6, partyStartsAt: null };
/** Three Fridays of pints, each ending on a shot. */
const fridays = [7, 14, 21].flatMap((d) => [at(pint, NOW - d * DAY), at(pint, NOW - d * DAY + HOUR), at(shot, NOW - d * DAY + 5 * HOUR)]);

describe("the big button (QOL-01)", () => {
  it("repeats the last drink of the evening", () => {
    expect(pourOf({ ...base, drinks: [...fridays, at(pint, NOW - 2 * HOUR), at(shot, NOW - HOUR)] }).kind).toBe("shot");
  });

  it("starts a new evening with what I usually have, not with the last glass of the last one", () => {
    expect(pourOf({ ...base, drinks: fridays }).kind).toBe("pint");
    expect(pourOf(base).kind).toBe("pint");
  });

  it("offers nothing with alcohol to whoever drives", () => {
    expect(pourOf({ ...base, driving: true })).toMatchObject({ kind: "soft", abv: 0 });
    expect(pourOf({ ...base, driving: true, drinks: [...fridays, at(pint, NOW - HOUR)] }).abv).toBe(0);
    expect(pourOf({ ...base, driving: true, drinks: [...fridays, at({ ...soft, volumeMl: 500 }, NOW - 9 * DAY)] })).toMatchObject({ kind: "soft", volumeMl: 500 });
  });

  it("pours the house pint, and leaves a drink taken off the row alone", () => {
    expect(pourOf({ ...base, drinks: fridays, houseAbv: 0.062 }).abv).toBe(0.062);
    expect(pourOf({ ...base, drinks: fridays, hidden: ["p:m-pint|500|50"] }).kind).toBe("shot");
  });

  it("does not repeat a drink planned for later", () => {
    expect(pourOf({ ...base, drinks: [at(pint, NOW - HOUR), at(shot, NOW + HOUR)] }).kind).toBe("pint");
  });
});
