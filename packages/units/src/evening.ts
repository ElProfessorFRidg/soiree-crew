const HOUR_MS = 3_600_000;

/** Nothing drunk for this long and the evening is over: the next glass starts another one. */
export const EVENING_BREAK_MS = 4 * HOUR_MS;
/** From this local hour a new day has begun, whatever happened before. */
export const EVENING_LATEST_HOUR = 12;

/** How a person's clock splits time: the night a moment falls in (`nightKey`), and its local hour. */
export interface NightClock {
  keyOf: (at: number) => string;
  hourOf: (at: number) => number;
}

/**
 * QOL-02: one night out is one evening, even when it runs past the day boundary. A glass at 6:20
 * with the previous one at 5:40 still belongs to the night before; after a break of four hours, or
 * from noon on, it belongs to the new day. `times` are the moments something was drunk, any order.
 * Returns the evening of any moment, those of `times` included.
 */
export function eveningsOf(times: readonly number[], clock: NightClock): (at: number) => string {
  const sorted = [...times].sort((a, b) => a - b);
  const keys: string[] = [];
  const next = (at: number, index: number): string => {
    const own = clock.keyOf(at);
    if (index < 0) return own;
    const before = keys[index]!;
    return before < own && at - sorted[index]! < EVENING_BREAK_MS && clock.hourOf(at) < EVENING_LATEST_HOUR ? before : own;
  };
  for (let i = 0; i < sorted.length; i++) keys.push(next(sorted[i]!, i - 1));
  return (at) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle]! <= at) low = middle + 1;
      else high = middle;
    }
    return next(at, low - 1);
  };
}

/** Where the drinks of the moment began: the first of `times` with no break of four hours since, or null. */
export function runStart(times: readonly number[], now: number): number | null {
  const past = times.filter((at) => at <= now).sort((a, b) => b - a);
  let start: number | null = null;
  let cursor = now;
  for (const at of past) {
    if (cursor - at >= EVENING_BREAK_MS) break;
    start = at;
    cursor = at;
  }
  return start;
}
