import { describe, expect, it } from "vitest";
import type { WhereToOption, WhereToResult } from "@/server/venueData";
import { budgetSteps, localCurrency, nextPlaces, othersHere, reasonsOf } from "./whereTo";

const option = (venueId: string, more: Partial<WhereToOption> = {}): WhereToOption => ({
  venueId, name: venueId, kind: "bar", lat: 0, lng: 0, address: "", crewVenue: true, openNow: null, happyNow: false, pint: null, average: null, currency: null,
  distanceM: null, wanted: false, hereNow: 0, explored: true, visits: 1, reasons: [], ...more,
});
const result = (options: WhereToOption[], suggestion: string | null, conquest: string | null = null): WhereToResult => ({ total: options.length, suggestion, conquest, options });
const names = (r: WhereToResult, openVenueId: string | null = null) => {
  const next = nextPlaces(r, openVenueId);
  return { suggestion: next.suggestion?.venueId ?? null, conquest: next.conquest?.venueId ?? null, wheel: next.wheel.map((o) => o.venueId) };
};

describe("where to next (N-11)", () => {
  it("never sends me to the bar I am in, whatever the server says", () => {
    const zinc = option("zinc", { current: true });
    const others = [option("tapis", { current: false }), option("cave", { current: false, explored: false })];
    expect(names(result([zinc, ...others], "zinc", "zinc"))).toEqual({ suggestion: "tapis", conquest: null, wheel: ["tapis", "cave"] });
    expect(names(result([zinc, ...others], "tapis", "cave"))).toEqual({ suggestion: "tapis", conquest: "cave", wheel: ["tapis", "cave"] });
  });

  it("knows my bar from the open check-in when an older server does not say", () => {
    const options = [option("zinc"), option("tapis")];
    expect(names(result(options, "zinc"), "zinc").suggestion).toBe("tapis");
    expect(names(result(options, "zinc")).suggestion).toBe("zinc");
    // A server that says so wins over a check-in this phone forgot to close.
    expect(names(result([option("zinc", { current: false }), option("tapis", { current: false })], "zinc"), "zinc").suggestion).toBe("zinc");
  });

  it("does not send me to the door I am standing at, even without a check-in", () => {
    const street = [option("zinc", { distanceM: 0 }), option("voisin", { distanceM: 35 }), option("tapis", { distanceM: 830 })];
    expect(names(result(street, "zinc"))).toEqual({ suggestion: "voisin", conquest: null, wheel: ["voisin", "tapis"] });
    // Further than the pavement in front of it, it is a place to go to.
    expect(names(result([option("zinc", { distanceM: 60 }), option("tapis", { distanceM: 830 })], "zinc")).suggestion).toBe("zinc");
  });

  it("picks nothing among closed places, or when there is nowhere else", () => {
    expect(names(result([option("zinc", { current: true }), option("tapis", { openNow: false })], null))).toEqual({ suggestion: null, conquest: null, wheel: [] });
  });

  it("says the place to conquer once, not as the pick too", () => {
    expect(names(result([option("cave", { explored: false }), option("tapis")], "cave", "cave")).conquest).toBeNull();
  });
});

describe("friends at a bar", () => {
  it("leaves me out, and falls back on everyone with an older server", () => {
    expect(othersHere({ hereNow: 1, othersHere: 0 })).toBe(0);
    expect(othersHere({ hereNow: 4, othersHere: 3 })).toBe(3);
    expect(othersHere({ hereNow: 2 })).toBe(2);
  });
});

describe("what is cheap depends on the crew's own bars", () => {
  const priced = (currency: string, ...pints: number[]) => pints.map((pint, i) => option(`${currency}${i}`, { pint, currency }));

  it("offers budgets around the usual price, in round figures of the currency", () => {
    expect(budgetSteps(priced("EUR", 550, 620, 700), "EUR")).toEqual([500, 600, 700]);
    expect(budgetSteps(priced("SEK", 7400, 8200, 8900), "SEK")).toEqual([7000, 8000, 9000]);
    expect(budgetSteps(priced("JPY", 650, 700, 780), "JPY")).toEqual([600, 700, 800]);
    expect(budgetSteps(priced("GBP", 300, 320), "GBP")).toEqual([250, 300, 350]);
  });

  it("counts in the money of the place when nobody here prices in mine", () => {
    expect(localCurrency([], "EUR")).toBe("EUR");
    expect(localCurrency([...priced("GBP", 550, 600), ...priced("EUR", 700)], "EUR")).toBe("EUR");
    expect(localCurrency([...priced("USD", 700), ...priced("GBP", 550, 600), option("dry")], "EUR")).toBe("GBP");
  });

  it("offers none before two bars have a price in my currency", () => {
    expect(budgetSteps([], "EUR")).toEqual([]);
    expect(budgetSteps([...priced("EUR", 600), ...priced("SEK", 7000, 8000)], "EUR")).toEqual([]);
  });

  it("uses the average drink where no pint is known", () => {
    expect(budgetSteps([option("a", { average: 600, currency: "EUR" }), option("b", { pint: 620, currency: "EUR" })], "EUR")).toEqual([500, 600, 700]);
  });

  it("drops « cheap » from a place that is not cheaper than the others", () => {
    const [low, middle, high] = priced("EUR", 450, 580, 590).map((o) => ({ ...o, reasons: ["cheap", "close"] as const })) as unknown as WhereToOption[];
    const all = [low!, middle!, high!];
    expect(reasonsOf(low!, all)).toEqual(["cheap", "close"]);
    expect(reasonsOf(middle!, all)).toEqual(["close"]);
    expect(reasonsOf(high!, all)).toEqual(["close"]);
    // The only price known: nothing to compare it with.
    expect(reasonsOf(low!, [low!])).toEqual(["close"]);
  });
});
