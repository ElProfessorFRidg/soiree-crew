import { describe, expect, it } from "vitest";
import { greetingKey, type GreetingSituation } from "./greeting";

const base: GreetingSituation = { hour: 22, bac: 0, trend: "steady", drinksTonight: 2, partyStartedMs: 3_600_000, designatedDriver: false, homeSafe: false };

describe("greeting line (JOY-02)", () => {
  it("follows the situation before the hour", () => {
    expect(greetingKey({ ...base, homeSafe: true })).toBe("greeting.home");
    expect(greetingKey({ ...base, designatedDriver: true })).toBe("greeting.driver");
    expect(greetingKey({ ...base, drinksTonight: 0 })).toBe("greeting.firstRound");
    expect(greetingKey({ ...base, trend: "rising", bac: 0.6 })).toBe("greeting.climbing");
  });

  it("says 'still standing' at 5 am only to someone still out", () => {
    expect(greetingKey({ ...base, hour: 5 })).toBe("greeting.lateNight");
    expect(greetingKey({ ...base, hour: 5, drinksTonight: 0, partyStartedMs: null })).toBe("greeting.morning");
  });

  it("stops waiting for the first round two hours into the party: some people never log", () => {
    expect(greetingKey({ ...base, drinksTonight: 0, partyStartedMs: 3 * 3_600_000 })).toBe("greeting.evening");
    expect(greetingKey({ ...base, drinksTonight: 0, partyStartedMs: 5 * 3_600_000, hour: 2 })).toBe("greeting.lateNight");
  });

  it("falls back to the hour", () => {
    expect(greetingKey({ ...base, partyStartedMs: null, hour: 19 })).toBe("greeting.apero");
    expect(greetingKey({ ...base, partyStartedMs: null, hour: 14 })).toBe("greeting.afternoon");
  });
});
