import { describe, expect, it } from "vitest";
import { greetingKey, type GreetingSituation } from "./greeting";

const base: GreetingSituation = { weekday: 3, newYearsEve: false, waterTonight: 0, outLastNight: false, partyLater: false, hour: 22, bac: 0, trend: "steady", drinksTonight: 2, partyStartedMs: 3_600_000, designatedDriver: false, homeSafe: false };

describe("greeting line (JOY-02)", () => {
  it("follows the situation before the hour", () => {
    expect(greetingKey({ ...base, homeSafe: true })).toBe("greeting.home");
    expect(greetingKey({ ...base, designatedDriver: true })).toBe("greeting.driver");
    expect(greetingKey({ ...base, drinksTonight: 0 })).toBe("greeting.firstRound");
    expect(greetingKey({ ...base, trend: "rising", bac: 0.6 })).toBe("greeting.climbing");
  });

  it("says 'still standing' at 5 am only to someone still out", () => {
    expect(greetingKey({ ...base, hour: 5 })).toBe("greeting.lateNight");
    expect(greetingKey({ ...base, hour: 5, drinksTonight: 0, partyStartedMs: null })).toBe("greeting.quietMorning");
  });

  it("stops waiting for the first round two hours into the party: some people never log", () => {
    expect(greetingKey({ ...base, drinksTonight: 0, partyStartedMs: 3 * 3_600_000 })).toBe("greeting.evening");
    expect(greetingKey({ ...base, drinksTonight: 0, partyStartedMs: 5 * 3_600_000, hour: 2 })).toBe("greeting.lateNight");
  });

  it("asks how the night was only to someone who had one", () => {
    const morning = { ...base, hour: 9, drinksTonight: 0, partyStartedMs: null };
    expect(greetingKey(morning)).toBe("greeting.quietMorning");
    expect(greetingKey({ ...morning, outLastNight: true })).toBe("greeting.morning");
  });

  it("knows the day, the party to come and New Year's Eve", () => {
    const day = { ...base, hour: 15, drinksTonight: 0, partyStartedMs: null };
    expect(greetingKey({ ...day, weekday: 5 })).toBe("greeting.friday");
    expect(greetingKey({ ...day, weekday: 5, hour: 12 })).toBe("greeting.afternoon");
    expect(greetingKey({ ...day, weekday: 0 })).toBe("greeting.sunday");
    expect(greetingKey({ ...day, weekday: 5, partyLater: true })).toBe("greeting.partyTonight");
    expect(greetingKey({ ...day, partyLater: true, newYearsEve: true })).toBe("greeting.newYear");
  });

  it("notices someone who keeps up with water", () => {
    expect(greetingKey({ ...base, waterTonight: 2 })).toBe("greeting.hydrated");
    expect(greetingKey({ ...base, waterTonight: 1 })).toBe("greeting.evening");
    expect(greetingKey({ ...base, drinksTonight: 1, waterTonight: 1 })).toBe("greeting.evening");
  });

  it("falls back to the hour", () => {
    expect(greetingKey({ ...base, partyStartedMs: null, hour: 19 })).toBe("greeting.apero");
    expect(greetingKey({ ...base, partyStartedMs: null, hour: 14 })).toBe("greeting.afternoon");
  });
});
