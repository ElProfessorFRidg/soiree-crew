import { FINGER_SETTLE_MS } from "@crew/games";
import type { Key } from "../keys";
import { clamp } from "../shapes";

/** ms after the phone has chosen: the others snap on nothing, one after the other, then the real one. */
export const HIT = 480;
export const SNAP = { word: HIT + 130, slip: HIT + 230, dock: HIT + 360, length: HIT + 520, lock: HIT + 500 } as const;

/** When the trap number `i` of `count` that were not chosen snaps. */
export const dudAt = (i: number, count: number): number => 40 + i * Math.min(80, 300 / Math.max(1, count));

/** The floor gets warmer while nobody moves: these are the moments. */
export const HEATS = [0.36, 0.7] as const;
export const heatAt = (ms: number): 0 | 1 | 2 => (ms >= HEATS[1] * FINGER_SETTLE_MS ? 2 : ms >= HEATS[0] * FINGER_SETTLE_MS ? 1 : 0);

export interface Twitch {
  bar: Key[];
  board: Key[];
}

/** While it settles the bars twitch in turn, faster and further, each trap on its own keys of one clock. */
export function twitches(count: number): Twitch[] {
  const out: Twitch[] = Array.from({ length: count }, () => ({ bar: [{ at: 0, sy: 1 }], board: [{ at: 0, r: 0 }] }));
  if (count === 0) return out;
  const free = out.map(() => 0);
  for (let at = 140, n = 0; at < FINGER_SETTLE_MS - 130; n++) {
    const heat = at / FINGER_SETTLE_MS;
    const i = n % count;
    // With two fingers a trap would start again before it has finished.
    const start = Math.max(at, free[i]!);
    const { bar, board } = out[i]!;
    bar.push({ at: start, sy: 1, ease: "out" }, { at: start + 50, sy: 0.9 - heat * 0.32, ease: "inOut" }, { at: start + 105, sy: 1.04 }, { at: start + 140, sy: 1 });
    board.push({ at: start, r: 0 }, { at: start + 55, r: (n % 2 ? 1 : -1) * (1.5 + heat * 4.5), ease: "inOut" }, { at: start + 140, r: 0 });
    free[i] = start + 141;
    at += clamp(200 - heat * 130, 70, 200);
  }
  return out;
}
