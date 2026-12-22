import { eveningsOf, nightKey, type NightClock } from "@crew/units";

const HOUR_MS = 3_600_000;
/** A party started longer ago than this is a trip: "tonight" is then the day's evening, not all of it. */
const ONE_NIGHT_MS = 18 * HOUR_MS;
/** What is drunk while getting ready counts in the party's evening. */
const GETTING_READY_MS = 3 * HOUR_MS;
/** How many evenings back a glass of water still says "this person logs their water". */
const HABIT_EVENINGS = 3;

interface Drunk {
  consumedAt: number;
  abv: number;
}
interface Water {
  at: number;
}

export const phoneClock = (boundary: number): NightClock => ({
  keyOf: (at) => nightKey(at, -new Date(at).getTimezoneOffset(), boundary),
  hourOf: (at) => new Date(at).getHours(),
});

/** The evening each moment belongs to, from what was drunk: an after-party past the day boundary stays in its night. */
export const eveningOf = (drinks: readonly Drunk[], boundary: number) => eveningsOf(drinks.map((d) => d.consumedAt), phoneClock(boundary));

/**
 * What was drunk and logged this evening, and nothing of the evenings before (QOL-02). During a
 * party (`partyStartsAt`) the evening is the party's, even when it goes on past the day boundary.
 */
export function tonightOf<D extends Drunk, W extends Water>(
  { drinks, water }: { drinks: readonly D[]; water: readonly W[] },
  now: number,
  boundary: number,
  partyStartsAt: number | null = null,
): { drinks: D[]; water: W[] } {
  const evening = eveningOf(drinks, boundary);
  const tonight = evening(now);
  const since = partyStartsAt !== null && partyStartsAt <= now && now - partyStartsAt < ONE_NIGHT_MS ? partyStartsAt - GETTING_READY_MS : Infinity;
  const isTonight = (at: number) => at >= since || evening(at) === tonight;
  return { drinks: drinks.filter((d) => isTonight(d.consumedAt)), water: water.filter((w) => isTonight(w.at)) };
}

/** The evening of the last glass: what a level still above zero the day after comes from. */
export function lastEveningOf<D extends Drunk, W extends Water>({ drinks, water }: { drinks: readonly D[]; water: readonly W[] }, boundary: number): { drinks: D[]; water: W[] } {
  const last = drinks.reduce((latest, d) => (d.abv > 0 ? Math.max(latest, d.consumedAt) : latest), 0);
  if (!last) return { drinks: [], water: [] };
  const evening = eveningOf(drinks, boundary);
  const key = evening(last);
  return { drinks: drinks.filter((d) => evening(d.consumedAt) === key), water: water.filter((w) => evening(w.at) === key) };
}

/**
 * Does this person write down the water they drink? Someone who never does drank some all the same:
 * the app then never tells them "no water tonight". True from the first glass of water logged tonight
 * or on one of the last evenings out.
 */
export function logsWater({ drinks, water }: { drinks: readonly Drunk[]; water: readonly Water[] }, now: number, boundary: number): boolean {
  if (!water.length) return false;
  const evening = eveningOf(drinks, boundary);
  const out = [...new Set(drinks.filter((d) => d.abv > 0 && d.consumedAt <= now).map((d) => evening(d.consumedAt)))].sort().slice(-HABIT_EVENINGS - 1);
  const recent = new Set([...out, evening(now)]);
  return water.some((w) => w.at <= now && recent.has(evening(w.at)));
}
