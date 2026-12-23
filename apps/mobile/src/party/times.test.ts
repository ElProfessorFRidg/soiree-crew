import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, pickedMinutes, shiftStart, slotLimits, slotOf, slotTimes, TRIP_END_MIN, type PartySlot } from "./times";

const zone = process.env.TZ;
beforeEach(() => void (process.env.TZ = "Europe/Paris"));
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

/** Friday 18 December 2026. */
const friday = () => new Date(2026, 11, 18).getTime();
const slot = (change: Partial<PartySlot> = {}): PartySlot => ({ kind: "party", day: friday(), start: 21 * 60, end: 27 * 60, tripDays: 2, tripEnd: TRIP_END_MIN, ...change });
const read = (at: number) => new Intl.DateTimeFormat("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(at).replace(" at ", " ").replace(", ", " ");

describe("the times of a new party (O-35)", () => {
  it("ends a trip on the day and at the hour the screen shows", () => {
    expect(read(slotTimes(slot({ kind: "trip", start: 12 * 60 })).endsAt)).toBe("Sunday 18:00");
    expect(read(slotTimes(slot({ kind: "trip", tripEnd: 3 * 60 })).endsAt)).toBe("Sunday 03:00");
    expect(read(slotTimes(slot({ kind: "trip", tripDays: 1, tripEnd: 21 * 60 + 30 })).endsAt)).toBe("Saturday 21:30");
  });

  it("runs a night past midnight", () => {
    const { startsAt, endsAt } = slotTimes(slot());
    expect([read(startsAt), read(endsAt)]).toEqual(["Friday 21:00", "Saturday 03:00"]);
  });

  it("keeps the day and the hour across a clock change", () => {
    const before = new Date(2026, 9, 24).getTime();
    expect(new Date(addDays(before, 2)).getDate()).toBe(26);
    expect(read(slotTimes(slot({ kind: "trip", day: before })).endsAt)).toBe("Monday 18:00");
  });

  it("never lets a trip end before it starts", () => {
    const late = slot({ kind: "trip", start: 26 * 60, tripDays: 1 });
    expect(slotLimits(late).tripEnd).toEqual({ min: 2 * 60 + 30, max: 23 * 60 + 30 });
    expect(slotLimits(slot({ kind: "trip" })).tripEnd.min).toBe(0);
  });

  it("reads the wheel as a time after the start", () => {
    expect(pickedMinutes(new Date(2026, 11, 18, 3, 10).getTime(), 21 * 60 + 30)).toBe(27 * 60);
    expect(pickedMinutes(new Date(2026, 11, 18, 23, 0).getTime(), 21 * 60 + 30)).toBe(23 * 60);
  });
});

describe("moving a party", () => {
  const round = (s: PartySlot) => slotTimes(slotOf({ kind: s.kind, ...slotTimes(s) }));

  it("opens on the times it has", () => {
    expect(slotOf({ kind: "party", ...slotTimes(slot()) })).toMatchObject({ day: friday(), start: 21 * 60, end: 27 * 60 });
    expect(slotOf({ kind: "trip", ...slotTimes(slot({ kind: "trip" })) })).toMatchObject({ day: friday(), start: 21 * 60, tripDays: 2, tripEnd: 18 * 60 });
    for (const s of [slot(), slot({ kind: "trip" }), slot({ start: 25 * 60, end: 30 * 60 })]) expect(round(s)).toEqual(slotTimes(s));
  });

  it("belongs to the evening before when it starts after midnight", () => {
    expect(slotOf({ kind: "party", ...slotTimes(slot({ start: 25 * 60, end: 30 * 60 })) })).toMatchObject({ day: friday(), start: 25 * 60, end: 30 * 60 });
  });

  it("takes the end along, so a later start does not shorten the night", () => {
    expect(shiftStart(slot(), 22 * 60 + 30)).toMatchObject({ start: 22 * 60 + 30, end: 28 * 60 + 30 });
    expect(shiftStart(slot({ kind: "trip" }), 22 * 60)).toMatchObject({ start: 22 * 60, tripDays: 2, tripEnd: 18 * 60 });
  });
});
