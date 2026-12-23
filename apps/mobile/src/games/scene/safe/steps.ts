import type { Key } from "../keys";

/** The next safe falls from the ceiling, on its feet. */
export const DROP = 420;
export const drops = (from: number): Key[] => [
  { at: 0, y: -from, ease: "in" },
  { at: 230, y: 0, ease: "out" },
  { at: 280, y: 0, sx: 1.03, sy: 0.95, ease: "inOut" },
  { at: 350, sx: 0.995, sy: 1.014, ease: "inOut" },
  { at: DROP, sx: 1, sy: 1 },
];
/** Degrees of an open door: past its edge, its back is what one sees. */
export const AJAR = 116;
export const SWING = { waits: 50, opens: 200, shuts: 110, turn: 100 } as const;
/** A door that slams moves the whole safe. */
export const SLAM = 220;
export const SLAMS: readonly Key[] = [{ at: 0, x: 0, r: 0, ease: "out" }, { at: 50, x: 6, r: 0.8, ease: "inOut" }, { at: 130, x: -3, r: -0.35, ease: "inOut" }, { at: SLAM, x: 0, r: 0 }];
/** While it waits, somebody tries the wheel. It is shut. */
export const TRY = 620;
export const TRIES: readonly Key[] = [{ at: 0, r: 0, ease: "inOut" }, { at: 130, r: 26, ease: "out" }, { at: 210, r: 18, ease: "inOut" }, { at: 330, r: 27, ease: "out" }, { at: TRY, r: 0 }];

/** The wall of boxes and the big dial come in as one piece each. */
export const WALL = 260;
export const comesUp = (room: number): Key[] => [{ at: 0, y: room, ease: "out" }, { at: 200, y: -8, ease: "inOut" }, { at: WALL, y: 0 }];
export const ROLL = 460;
export const rolls = (from: number): Key[] => [{ at: 0, x: from, r: from > 0 ? 220 : -220, ease: "out" }, { at: 330, x: 0, r: -8, ease: "inOut" }, { at: ROLL, x: 0, r: 0 }];
/** Time is up: the dial shakes. */
export const RING = 420;
export const RINGS: readonly Key[] = [0, 9, -8, 7, -5, 3, 0].map((x, i) => ({ at: i * 70, x, r: x * 0.4 }));

/** ms on the clock of an accusation. */
export interface Blow {
  /** Doors that open on the wall. */
  wave: number;
  /** The wall falls, the box that matters comes forward. */
  comes: number;
  /** It is there. */
  there: number;
  /** Nothing holds the moth any more. */
  free: number;
  title: number;
  slip: number;
  dock: number;
  lock: number;
  length: number;
}
/** It was them: three blows from inside, and the door leaves. */
export const CAUGHT: Blow = { wave: 0, comes: 70, there: 270, free: 470, title: 560, slip: 700, dock: 850, lock: 1_000, length: 1_100 };
/** It was not: their box has the word, everybody's has it, except one. */
export const MISSED: Blow = { wave: 230, comes: 740, there: 930, free: 930, title: 1_020, slip: 1_180, dock: 1_300, lock: 1_450, length: 1_500 };
/** The last guess: the word falls into the safe. */
export const TOLD = { slip: 260, dock: 400, lock: 800, length: 460 } as const;

export const pressed: readonly Key[] = [{ at: 0, s: 1, ease: "out" }, { at: 50, s: 0.95, ease: "inOut" }, { at: 120, s: 1 }];
/** A door of the wall, in degrees. */
export const pops = (at: number): Key[] => [{ at, r: 0, ease: "out" }, { at: at + 150, r: 102, ease: "inOut" }, { at: at + 220, r: 96 }];
export const wallFalls = (at: number, by: number): Key[] => [{ at, y: 0, ease: "fall" }, { at: at + 230, y: by }, { at: at + 231, o: 0 }];

/** From its place on the wall to the middle of the table. Around the middle of its foot. */
export const forward = ({ comes, there }: Blow, from: { x: number; y: number; sx: number; sy: number }): Key[] => [
  { at: comes - 1, ...from, o: 0 },
  { at: comes, o: 1, ease: "lift" },
  { at: there - 40, x: 0, y: -5, sx: 1.03, sy: 1.03, ease: "inOut" },
  { at: there, y: 0, sx: 1, sy: 1 },
];
export const beatenFrom: readonly Key[] = [
  { at: CAUGHT.there, x: 0, r: 0 },
  ...[7, -8, 8, -7, 9, -9].map((x, i): Key => ({ at: CAUGHT.there + 25 + i * 30, x, r: x * 0.18 })),
  { at: CAUGHT.free + 10, x: 0, r: 0 },
];
/** A door that flies at whoever looks, then falls out of the screen. */
export const flies = (at: number, down: number): Key[] => [
  { at, x: 0, y: 0, r: 0, s: 1, ease: "out" },
  { at: at + 90, x: -30, y: -44, r: -10, s: 1.24, ease: "in" },
  { at: at + 390, x: -210, y: down, r: -78, s: 2.1 },
  { at: at + 391, o: 0 },
];
export const spun = (at: number): Key[] => [{ at: at - 260, r: 0, ease: "in" }, { at, r: 420 }];

/** The moth: out of the hole, once around, then it settles. */
export const FLUTTER = 520;
export const flutters = (at: number): Key[] => [
  { at: at - 1, x: 0, y: 34, s: 0.4, o: 0 },
  { at, o: 1, ease: "out" },
  { at: at + 170, x: -46, y: -18, r: -20, s: 0.86, ease: "inOut" },
  { at: at + 350, x: 40, y: -40, r: 16, s: 1.14, ease: "inOut" },
  { at: at + FLUTTER, x: 0, y: 0, r: 0, s: 1 },
];
export const beats = (at: number): Key[] => Array.from({ length: 9 }, (_, i) => ({ at: at + (i * FLUTTER) / 8, sx: i % 2 ? 0.28 : 1 }));
/** It lives: two beats of its wings, now and then. */
export const WINGS = 520;
export const twoBeats: readonly Key[] = [1, 0.3, 1, 0.3, 1].map((sx, i) => ({ at: i * 130, sx, ease: "inOut" }));

export const slams = (at: number): Key[] => [{ at: at - 1, s: 1.3, o: 0 }, { at, o: 1, ease: "slam" }, { at: at + 170, s: 1 }];
/** The paper with the word falls in its place. */
export const paperFalls = (at: number): Key[] => [{ at: at - 1, y: -250, r: -16, o: 0 }, { at, o: 1, ease: "in" }, { at: at + 170, y: 0, r: -2, ease: "out" }, { at: at + 210, r: -3.4, ease: "inOut" }, { at: at + 270, r: -2 }];
