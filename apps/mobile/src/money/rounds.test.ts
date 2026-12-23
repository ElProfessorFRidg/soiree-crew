import { describe, expect, it } from "vitest";
import { roundCurrency, roundLoggedKey, roundMembers } from "./rounds";

const people = [
  { userId: "me", name: "Léa", seen: true, driver: false },
  { userId: "tom", name: "Tom", seen: true, driver: false },
  { userId: "ines", name: "Inès", seen: false, driver: false },
  { userId: "sam", name: "Sam", seen: true, driver: true },
];
const PINT = 0.05;

describe("who a round is for (N-18)", () => {
  it("starts with the people seen tonight, without the driver when there is alcohol in it", () => {
    expect(roundMembers(people, new Map(), PINT, "me")).toEqual(["me", "tom"]);
    expect(roundMembers(people, new Map(), 0, "me")).toEqual(["me", "tom", "sam"]);
  });

  it("keeps what I ticked myself, whatever the drink", () => {
    const picked = new Map([["ines", true], ["tom", false], ["sam", true]]);
    expect(roundMembers(people, picked, PINT, "me")).toEqual(["me", "ines", "sam"]);
    expect(roundMembers(people, picked, 0, "me")).toEqual(["me", "ines", "sam"]);
  });

  it("counts me in when I hold the phone, and everyone with a server that does not say who came", () => {
    expect(roundMembers([{ userId: "me", name: "Léa", seen: false }], new Map(), PINT, "me")).toEqual(["me"]);
    expect(roundMembers([{ userId: "me", name: "Léa" }, { userId: "tom", name: "Tom" }], new Map(), PINT, "me")).toEqual(["me", "tom"]);
  });
});

describe("the amount of a round", () => {
  it("only speaks of an expense when there is one", () => {
    expect(roundLoggedKey(2800)).toBe("money.roundLogged");
    expect(roundLoggedKey(0)).toBe("money.roundLoggedNoAmount");
  });

  it("is in the pool's currency, mine before there is a pool", () => {
    expect(roundCurrency({ pool: { id: "p", currency: "GBP" } }, "EUR")).toBe("GBP");
    expect(roundCurrency({ pool: null }, "EUR")).toBe("EUR");
    expect(roundCurrency({}, "EUR")).toBe("EUR");
    expect(roundCurrency(null, "EUR")).toBe("EUR");
  });
});
