import { describe, expect, it } from "vitest";
import type { PoolExpense, PoolSummary } from "@/server/moneyData";
import { budgetLine, canDeleteExpense, countedShares, foldPools } from "./pools";

const DAY = 24 * 3_600_000;
const now = 400 * DAY;
const pool = (id: string, myBalance: number, ago?: number): PoolSummary => ({ id, name: id, currency: "EUR", partyId: null, myBalance, members: 2, ...(ago === undefined ? {} : { lastAt: now - ago * DAY }) });
const expense = (extra: Partial<PoolExpense> = {}): PoolExpense => ({ id: "e", payerId: "tom", amount: 1000, currency: "EUR", description: "Pizza", split: { kind: "equal", members: ["tom", "lea"] }, at: now, createdBy: "ines", ...extra });

describe("the pool list", () => {
  it("folds pools settled for more than 30 days, never one with an open balance", () => {
    const { shown, folded } = foldPools([pool("debt", -500, 200), pool("fresh", 0, 29), pool("old", 0, 31)], now);
    expect(shown.map((p) => p.id)).toEqual(["debt", "fresh"]);
    expect(folded.map((p) => p.id)).toEqual(["old"]);
  });
  it("puts open balances first, and folds nothing an older server gives no date for", () => {
    const { shown, folded } = foldPools([pool("square", 0), pool("debt", -500)], now);
    expect(shown.map((p) => p.id)).toEqual(["debt", "square"]);
    expect(folded).toEqual([]);
  });
});

describe("an expense", () => {
  it("can only be deleted by who added it or who paid", () => {
    expect(canDeleteExpense(expense(), "ines")).toBe(true);
    expect(canDeleteExpense(expense(), "tom")).toBe(true);
    expect(canDeleteExpense(expense(), "lea")).toBe(false);
    expect(canDeleteExpense(expense(), undefined)).toBe(false);
  });
  it("shows each share in the pool's currency, the one that counts", () => {
    expect(countedShares(expense(), "EUR")).toEqual({ currency: "EUR", shares: { tom: 500, lea: 500 } });
    expect(countedShares(expense({ currency: "GBP", poolAmount: 1180 }), "EUR")).toEqual({ currency: "EUR", shares: { tom: 590, lea: 590 } });
  });
});

describe("the budget line (N-20)", () => {
  it("does not wait for the network when there is no party", () => {
    expect(budgetLine(false, null)).toBe("perNight");
    expect(budgetLine(true, null)).toBe("waiting");
    expect(budgetLine(true, 0)).toBe("spent");
  });
});
