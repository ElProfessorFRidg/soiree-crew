import { describe, expect, it } from "vitest";
import { homeAfter } from "./homeRule";

describe("where home is", () => {
  const flat = { lat: 48.8512, lng: 2.3933 };
  const parents = { lat: 48.8662, lng: 2.3933 };

  it("is the first place called home, and stays there after one tap elsewhere", () => {
    expect(homeAfter(null, flat)).toEqual(flat);
    expect(homeAfter(flat, { lat: 48.8513, lng: 2.3934 })).toEqual({ lat: 48.8513, lng: 2.3934 });
    expect(homeAfter(flat, parents)).toEqual({ ...flat, other: parents });
  });

  it("moves once the new place is said twice, and forgets the other place back home", () => {
    expect(homeAfter({ ...flat, other: parents }, parents)).toEqual(parents);
    expect(homeAfter({ ...flat, other: parents }, flat)).toEqual(flat);
    expect(homeAfter({ ...flat, other: parents }, { lat: 48.9, lng: 2.5 })).toEqual({ ...flat, other: { lat: 48.9, lng: 2.5 } });
  });
});
