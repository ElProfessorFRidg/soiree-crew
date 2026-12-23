import type { PoolDetail } from "@/server/moneyData";

export interface Debt {
  otherId: string;
  name: string;
  amount: number;
  currency: string;
  iOwe: boolean;
}

/** What the morning screen may say about money. "Tout le monde est quitte" is only said when it was read and true. */
export type MorningAccounts = { kind: "loading" } | { kind: "failed" } | { kind: "none" } | { kind: "allSquare" } | { kind: "meSquare" } | { kind: "debts"; debts: Debt[] };

/** `pool`: undefined while it loads, null when the night has no pool. */
export function morningAccounts(pool: PoolDetail | null | undefined, me: string | undefined, failed: boolean): MorningAccounts {
  if (failed) return { kind: "failed" };
  if (pool === undefined) return { kind: "loading" };
  if (pool === null) return { kind: "none" };
  const nameOf = (userId: string) => pool.members.find((m) => m.userId === userId)?.name ?? "?";
  const transfers = pool.settlement.flatMap((s) => s.transfers.map((t) => ({ ...t, currency: s.currency })));
  if (transfers.length === 0) return { kind: "allSquare" };
  const debts = transfers
    .filter((t) => t.fromId === me || t.toId === me)
    .map((t) => {
      const iOwe = t.fromId === me;
      const otherId = iOwe ? t.toId : t.fromId;
      return { otherId, name: nameOf(otherId), amount: t.amount, currency: t.currency, iOwe };
    });
  return debts.length ? { kind: "debts", debts } : { kind: "meSquare" };
}
