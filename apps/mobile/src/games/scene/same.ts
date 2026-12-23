import type { Payer } from "../ui/penalties";

/** Those who take the amount most people take, for no reason of their own. */
export function theSame(payers: readonly Payer[]): { sips: number; same: Payer[] } {
  const by = new Map<number, Payer[]>();
  for (const p of payers) if (p.offer.kind === "sips_or_forfeit" && !p.forfeit && !p.why) by.set(p.offer.sips, [...(by.get(p.offer.sips) ?? []), p]);
  let best: { sips: number; same: Payer[] } = { sips: 0, same: [] };
  for (const [sips, same] of by) if (same.length > best.same.length) best = { sips, same };
  return best;
}
