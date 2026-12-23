import { inPoolCurrency, isSettled, shares } from "@crew/money";
import type { PoolExpense, PoolSummary } from "@/server/moneyData";

const FOLD_AFTER_MS = 30 * 24 * 3_600_000;

/** O-70: open balances first; pools settled for a month are folded away. An older server gives no date, so nothing folds. */
export function foldPools<P extends PoolSummary>(pools: readonly P[], now: number): { shown: P[]; folded: P[] } {
  const settled = (p: P) => isSettled(p.myBalance, p.currency);
  const old = (p: P) => settled(p) && p.lastAt !== undefined && now - p.lastAt > FOLD_AFTER_MS;
  const shown = pools.filter((p) => !old(p)).sort((a, b) => Number(settled(a)) - Number(settled(b)));
  return { shown, folded: pools.filter(old) };
}

/** The server's own rule: who added it, or who paid. */
export function canDeleteExpense(expense: Pick<PoolExpense, "createdBy" | "payerId">, me: string | undefined): boolean {
  return me !== undefined && (expense.createdBy === me || expense.payerId === me);
}

/** What each person's share weighs in the pool, computed like the server does. */
export function countedShares(expense: PoolExpense, poolCurrency: string): { currency: string; shares: Record<string, number> } {
  const counted = inPoolCurrency(expense, poolCurrency, expense.poolAmount ?? null);
  return { currency: counted.currency, shares: shares(counted) };
}

/** N-20: the budget alone outside a party, what is spent of it during one. */
export function budgetLine(inParty: boolean, spent: number | null): "perNight" | "waiting" | "spent" {
  if (!inParty) return "perNight";
  return spent === null ? "waiting" : "spent";
}
