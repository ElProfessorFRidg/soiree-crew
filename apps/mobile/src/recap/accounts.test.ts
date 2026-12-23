import { describe, expect, it } from "vitest";
import type { PoolDetail } from "@/server/moneyData";
import { morningAccounts } from "./accounts";

const pool = (transfers: { fromId: string; toId: string; amount: number }[]): PoolDetail => ({
  pool: { id: "p", name: "Samedi", currency: "EUR", partyId: "night" },
  members: [
    { userId: "me", name: "Ana", payment: null },
    { userId: "tom", name: "Tom", payment: null },
    { userId: "lea", name: "Léa", payment: null },
  ],
  expenses: [],
  repayments: [],
  settlement: [{ currency: "EUR", balance: {}, transfers }],
});

describe("what the morning says about money", () => {
  it("says nothing before it knows, and says so when it could not read", () => {
    expect(morningAccounts(undefined, "me", false)).toEqual({ kind: "loading" });
    expect(morningAccounts(undefined, "me", true)).toEqual({ kind: "failed" });
  });
  it("has no accounts at all for a night without a pool", () => {
    expect(morningAccounts(null, "me", false)).toEqual({ kind: "none" });
  });
  it("calls everyone square only when nobody owes anything", () => {
    expect(morningAccounts(pool([]), "me", false)).toEqual({ kind: "allSquare" });
    expect(morningAccounts(pool([{ fromId: "tom", toId: "lea", amount: 4000 }]), "me", false)).toEqual({ kind: "meSquare" });
  });
  it("lists what I owe and what I am owed", () => {
    const debts = morningAccounts(pool([{ fromId: "me", toId: "lea", amount: 1200 }, { fromId: "tom", toId: "me", amount: 500 }, { fromId: "tom", toId: "lea", amount: 1 }]), "me", false);
    expect(debts).toEqual({
      kind: "debts",
      debts: [
        { otherId: "lea", name: "Léa", amount: 1200, currency: "EUR", iOwe: true },
        { otherId: "tom", name: "Tom", amount: 500, currency: "EUR", iOwe: false },
      ],
    });
  });
});
