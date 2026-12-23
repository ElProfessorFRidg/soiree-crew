import type { VenueSummary, WhereToOption, WhereToReason, WhereToResult } from "@/server/venueData";

/** Who else of the crew is at a bar: being there alone is not "1 of the crew here". An older server only counts everyone. */
export function othersHere(venue: Pick<VenueSummary, "hereNow" | "othersHere">): number {
  return venue.othersHere ?? venue.hereNow;
}

/** Whether I am checked in there. An older server does not say: this phone knows its own open check-in. */
export function isCurrent(option: Pick<WhereToOption, "venueId" | "current">, openVenueId: string | null): boolean {
  return option.current ?? option.venueId === openVenueId;
}

/** Closer than this and it is the door I am standing at, checked in or not. */
const AT_THE_DOOR_M = 40;

/** The bar I am standing at, from the position alone: the nearest, since two doors can share the same forty metres. */
export function standingAt(options: readonly WhereToOption[]): string | null {
  const near = options.filter((o) => o.distanceM !== null && o.distanceM <= AT_THE_DOOR_M).sort((a, b) => a.distanceM! - b.distanceM!);
  return near[0]?.venueId ?? null;
}

/** N-11: "Where to?" is about the next place, so neither the picks nor the roulette name the bar I am in or a closed one. */
export function nextPlaces(result: WhereToResult | null, openVenueId: string | null): { suggestion: WhereToOption | null; conquest: WhereToOption | null; wheel: WhereToOption[] } {
  const door = standingAt(result?.options ?? []);
  const wheel = (result?.options ?? []).filter((o) => o.openNow !== false && !isCurrent(o, openVenueId) && o.venueId !== door);
  const named = (id: string | null | undefined) => wheel.find((o) => o.venueId === id) ?? null;
  // An older server can pick the bar I am in: the next best one takes its place.
  const suggestion = named(result?.suggestion) ?? (result?.suggestion ? wheel[0] : null) ?? null;
  const conquest = named(result?.conquest);
  return { suggestion, conquest: conquest === suggestion ? null : conquest, wheel };
}

type Priced = Pick<WhereToOption, "pint" | "average" | "currency">;
const priceOf = (o: Priced) => o.pint ?? o.average;

/** The usual price among these places in one currency, null before two of them have one. */
function usualPrice(options: readonly Priced[], currency: string): number | null {
  const prices = options.flatMap((o) => (o.currency === currency ? (priceOf(o) ?? []) : [])).sort((a, b) => a - b);
  if (prices.length < 2) return null;
  const middle = prices.length / 2;
  return (prices[Math.ceil(middle) - 1]! + prices[Math.floor(middle)]!) / 2;
}

/** The largest round figure (1, 2 or 5, then zeros) that fits. */
function roundStep(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(max));
  return unit * ([5, 2].find((n) => n * unit <= max) ?? 1);
}

/** The money a pint is counted in around here: mine when someone noted a price in it, else the most common. */
export function localCurrency(options: readonly Priced[], mine: string): string {
  const seen = options.flatMap((o) => (priceOf(o) !== null && o.currency ? [o.currency] : []));
  if (!seen.length || seen.includes(mine)) return mine;
  return seen.reduce((best, c) => (seen.filter((x) => x === c).length > seen.filter((x) => x === best).length ? c : best), seen[0]!);
}

/** Three budgets around what a glass usually costs in the crew's bars, in minor units: 5, 6 and 7 mean nothing in kronor. */
export function budgetSteps(options: readonly Priced[], currency: string): number[] {
  const usual = usualPrice(options, currency);
  if (!usual) return [];
  const step = roundStep(usual / 5);
  const middle = Math.round(usual / step) * step;
  return [middle - step, middle, middle + step];
}

/** A tenth under the usual price is where "cheap" starts. */
const CHEAP_SHARE = 0.9;

/** The server's reasons, without "cheap" for a place that costs about what the others do. */
export function reasonsOf(option: WhereToOption, known: readonly WhereToOption[]): WhereToReason[] {
  const price = priceOf(option);
  const usual = option.currency ? usualPrice(known, option.currency) : null;
  const cheap = price !== null && usual !== null && price <= usual * CHEAP_SHARE;
  return option.reasons.filter((reason) => reason !== "cheap" || cheap);
}
