import type { Key } from "../keys";
import { rad } from "../shapes";

/** One beat of the countdown, ms. */
export const BEAT = 700;

/** The hand comes up from under the dock. */
export const RISE = 380;
export const rises = (from: number): Key[] => [{ at: 0, y: from, ease: "out" }, { at: 260, y: -10, ease: "inOut" }, { at: RISE, y: 0 }];
/** It hammers its cuff at each number. */
export const HAMMER = 300;
export const HAMMERS: readonly Key[] = [{ at: 0, y: 0, ease: "out" }, { at: 70, y: -26, sy: 1.05, ease: "slam" }, { at: 190, y: 6, sy: 0.955, ease: "out" }, { at: HAMMER, y: 0, sy: 1 }];
/** It leans twice while the table reads. */
export const SWAY = 1_300;
export const SWAYS: readonly Key[] = [{ at: 0, r: 0, ease: "inOut" }, { at: 330, r: -2.4, ease: "inOut" }, { at: 700, r: 1.6, ease: "inOut" }, { at: 1_010, r: -0.8, ease: "inOut" }, { at: SWAY, r: 0 }];

/** Zero: the hand tips towards the table, its finger ends in front of everybody. */
export const NOW = 460;
export const TIPS: readonly Key[] = [{ at: 0, sy: 1, ease: "in" }, { at: 110, sy: 0.34, y: 10 }, { at: 111, o: 0 }];
export const COMES: readonly Key[] = [{ at: 89, s: 0.86, y: -60, o: 0 }, { at: 90, s: 0.86, y: -60, o: 1, ease: "in" }, { at: 230, s: 1.24, y: 14, ease: "inOut" }, { at: 370, s: 1, y: 0 }];
export const SAID: readonly Key[] = [{ at: 199, s: 1.5, o: 0 }, { at: 200, s: 1.5, o: 1, ease: "slam" }, { at: 310, s: 0.96, ease: "out" }, { at: NOW, s: 1 }];

/** A board comes in from the side its hands will come from, one after the other. */
export const ROWS = 420;
export const slidesIn = (i: number, count: number, left: boolean): Key[] => {
  const at = Math.min(16, 200 / count) * i;
  return [{ at, x: left ? -70 : 70, o: 0, ease: "out" }, { at: at + 60, o: 1, ease: "out" }, { at: at + 210, x: 0, o: 1 }];
};
/** A finger lands on a board: 1 when it comes from the left. */
export const FINGER = 230;
export const lands = (way: 1 | -1): Key[] => [{ at: 0, x: way * -190, ease: "slam" }, { at: 110, x: way * 9, ease: "out" }, { at: 200, x: 0 }];
export const nudged = (way: 1 | -1): Key[] => [{ at: 90, x: 0, ease: "out" }, { at: 145, x: way * 8, r: way * 0.7, ease: "inOut" }, { at: FINGER, x: 0, r: 0 }];
/** Everybody has pointed: the board says no, the minus buttons show where to take one back. */
export const NO = 340;
export const SHAKES: readonly Key[] = [{ at: 0, x: 0 }, { at: 50, x: -9 }, { at: 120, x: 8 }, { at: 190, x: -5 }, { at: 260, x: 3 }, { at: NO, x: 0 }];
export const JUMPS: readonly Key[] = [{ at: 0, s: 1, ease: "out" }, { at: 110, s: 1.42, ease: "inOut" }, { at: 220, s: 0.94, ease: "inOut" }, { at: NO, s: 1 }];

const START = 60;
/** From the start of a jab to its touch. */
const REACH = 106;

export interface JabTimes {
  /** When each hand starts, ms. */
  starts: number[];
  first: number;
  last: number;
  slip: number;
  dock: number;
  lock: number;
  length: number;
}

/** Every finger comes back, faster and faster when there are many. */
export function jabTimes(fingers: number): JabTimes {
  const gap = fingers > 1 ? Math.min(84, 460 / (fingers - 1)) : 0;
  const starts = Array.from({ length: fingers }, (_, i) => START + i * gap);
  const last = (starts[fingers - 1] ?? START) + REACH;
  return { starts, first: START + REACH, last, slip: last + 130, dock: last + 300, lock: Math.max(1_000, last + 560), length: last + 260 };
}

/** In the hand's own direction: from off the screen to the board, a little too far, back. */
export const jabs = (at: number, from: number): Key[] => [{ at: at - 1, x: -from, o: 0 }, { at, x: -from, o: 1, ease: "slam" }, { at: at + REACH, x: 12, ease: "out" }, { at: at + REACH + 64, x: 0 }];

/** The board takes each blow in its own direction, then gives in to the last one. `from`: where it comes from. */
export function beaten({ starts, last, length }: JabTimes, turns: readonly number[], from: Key | null): Key[] {
  const keys: Key[] = [from ? { ...from, at: 0, ease: "out" } : { at: 0, s: 0.6, o: 0, ease: "out" }, { at: START + 60, x: 0, y: 0, sx: 1, sy: 1, o: 1 }];
  let free = START + 60;
  starts.forEach((start, i) => {
    const hit = start + REACH;
    if (hit < free || hit + 60 > last) return;
    const way = rad(turns[i] ?? 0);
    keys.push({ at: hit, x: 0, y: 0, r: 0, ease: "out" }, { at: hit + 22, x: Math.cos(way) * 13, y: Math.sin(way) * 13, r: i % 2 ? 2.2 : -2.2, ease: "inOut" }, { at: hit + 58, x: 0, y: 0, r: 0 });
    free = hit + 60;
  });
  keys.push({ at: last, sx: 1, sy: 1, ease: "out" }, { at: last + 50, sx: 0.93, sy: 0.86, ease: "inOut" }, { at: last + 130, sx: 1.05, sy: 1.04, ease: "inOut" }, { at: length, sx: 1, sy: 1 });
  return keys;
}

/** The secret card: what it costs lands once the hand is up. */
export const TELL = { slip: 420, dock: 560, lock: 1_000 } as const;
/** A name is poked by the index that comes out of the fist. */
export const POKE = 420;
export const POKED: readonly Key[] = [{ at: 0, y: 26, o: 0 }, { at: 60, y: 26, o: 1, ease: "out" }, { at: 220, y: -16, r: -2, ease: "inOut" }, { at: 330, y: 3, r: 1, ease: "inOut" }, { at: POKE, y: 0, r: 0 }];
/** The fist opens a little when it is asked to talk. */
export const SQUEEZE = 200;
export const SQUEEZES: readonly Key[] = [{ at: 0, sx: 0.96, sy: 1.04, ease: "inOut" }, { at: 100, sx: 1.03, sy: 0.98, ease: "inOut" }, { at: SQUEEZE, sx: 1, sy: 1 }];
