import { describe, expect, it } from "vitest";
import { lastEveningOf, logsWater, tonightOf } from "./evening";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const drink = (when: number) => ({ consumedAt: when, abv: 0.05 });
const glass = (when: number) => ({ at: when });

describe("tonight is one evening", () => {
  it("leaves out the evenings before", () => {
    const log = { drinks: [drink(at(11, 22)), drink(at(11, 23)), drink(at(18, 21))], water: [glass(at(11, 23, 30))] };
    const tonight = tonightOf(log, at(18, 22), 6);
    expect(tonight.drinks).toEqual([drink(at(18, 21))]);
    expect(tonight.water).toEqual([]);
  });

  it("does not go back to zero at the day boundary while the night goes on", () => {
    const log = { drinks: [drink(at(18, 23)), drink(at(19, 2)), drink(at(19, 5, 30))], water: [glass(at(19, 4))] };
    expect(tonightOf(log, at(19, 6, 5), 6)).toEqual(log);
    expect(tonightOf(log, at(19, 11), 6)).toEqual({ drinks: [], water: [] });
  });

  it("follows the party when nobody drank for a while", () => {
    const log = { drinks: [drink(at(18, 19)), drink(at(18, 22))], water: [glass(at(18, 23))] };
    expect(tonightOf(log, at(19, 6, 30), 6, at(18, 21))).toEqual(log);
    // A trip that started two days ago is not "tonight".
    expect(tonightOf(log, at(20, 22), 6, at(18, 18)).drinks).toEqual([]);
  });
});

describe("the evening before", () => {
  it("is the one of the last glass, alone", () => {
    const log = { drinks: [drink(at(11, 22)), drink(at(18, 23)), drink(at(19, 1))], water: [glass(at(11, 23)), glass(at(19, 1, 30))] };
    expect(lastEveningOf(log, 6)).toEqual({ drinks: log.drinks.slice(1), water: [glass(at(19, 1, 30))] });
    expect(lastEveningOf({ drinks: [], water: [glass(at(11, 23))] }, 6)).toEqual({ drinks: [], water: [] });
  });
});

describe("who logs their water", () => {
  const evenings = [11, 12, 18, 19].map((day) => drink(at(day, 22)));

  it("is nobody before a first glass, and nobody who stopped several evenings ago", () => {
    expect(logsWater({ drinks: evenings, water: [] }, at(19, 23), 6)).toBe(false);
    expect(logsWater({ drinks: [drink(at(4, 22)), ...evenings], water: [glass(at(4, 23))] }, at(19, 23), 6)).toBe(false);
  });

  it("is whoever did tonight or on one of the last three evenings out", () => {
    expect(logsWater({ drinks: evenings, water: [glass(at(19, 22, 30))] }, at(19, 23), 6)).toBe(true);
    expect(logsWater({ drinks: evenings, water: [glass(at(11, 23))] }, at(19, 23), 6)).toBe(true);
  });
});
