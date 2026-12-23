import { describe, expect, it } from "vitest";
import { isBigExpense } from "./threshold";

describe("what counts as a big expense, per currency (QOL-19)", () => {
  it("waits from 50 euros, and from about as much elsewhere", () => {
    expect(isBigExpense(4_999, "EUR")).toBe(false);
    expect(isBigExpense(5_000, "EUR")).toBe(true);
    // 50 koruna, 50 yen or 50 roubles are a coffee at most.
    for (const currency of ["CZK", "JPY", "RUB", "HUF", "SEK"]) expect(isBigExpense(5_000, currency)).toBe(false);
    expect(isBigExpense(125_000, "CZK")).toBe(true);
    expect(isBigExpense(800_000, "JPY")).toBe(true);
  });
  it("falls back on 50 units, or 5000 where there are no cents", () => {
    expect(isBigExpense(5_000, "ZMW")).toBe(true);
    expect(isBigExpense(5_000, "UGX")).toBe(false);
    expect(isBigExpense(500_000, "UGX")).toBe(true);
  });
});
