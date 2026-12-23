import type { RoundPerson, RoundsState } from "@/server/moneyData";

/**
 * N-18: who the round is for. Ticked by hand first (`picked`); otherwise the people seen tonight,
 * except whoever drives when there is alcohol in it. An older server does not say who came.
 */
export function roundMembers(present: readonly RoundPerson[], picked: ReadonlyMap<string, boolean>, abv: number, me: string | undefined): string[] {
  const joins = (p: RoundPerson) => !(p.driver && abv > 0) && (p.userId === me || p.seen !== false);
  return present.filter((p) => picked.get(p.userId) ?? joins(p)).map((p) => p.userId);
}

/** The expense lands in the party's pool, and the server refuses any other currency there. */
export function roundCurrency(state: Pick<RoundsState, "pool"> | null, mine: string): string {
  return state?.pool?.currency ?? mine;
}

export function roundLoggedKey(amount: number): "money.roundLogged" | "money.roundLoggedNoAmount" {
  return amount > 0 ? "money.roundLogged" : "money.roundLoggedNoAmount";
}
