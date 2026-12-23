import type { Key } from "../keys";

/** ms on the clock of a verdict: the gavel strikes, the word is shouted, the paper lands, the buttons come. */
export const HIT = 240;
export const BLOW = { word: HIT + 100, slip: HIT + 300, dock: HIT + 460, lock: 1_100, length: HIT + 620 } as const;

/** Two colours shut on the scene before, then the scales come up between them. */
const SHUT = 190;
export const RISE = { shut: SHUT, length: 560 } as const;
export const closes = (from: number): Key[] => [
  { at: 0, x: from, ease: "in" },
  { at: SHUT, x: 0 },
];
export const comesUp = (room: number): Key[] => [
  { at: SHUT - 60, y: room, ease: "out" },
  { at: SHUT + 150, y: -9, ease: "inOut" },
  { at: SHUT + 240, y: 0 },
];
/** The scales settle once they are up. */
export const SETTLES: readonly Key[] = [
  { at: SHUT + 100, r: 0, ease: "inOut" },
  { at: SHUT + 190, r: -5, ease: "inOut" },
  { at: SHUT + 280, r: 2.4, ease: "inOut" },
  { at: RISE.length, r: 0 },
];
export const ASKS: readonly Key[] = [
  { at: SHUT + 40, y: -16, o: 0, ease: "out" },
  { at: SHUT + 180, y: 0, o: 1 },
];

/** The question makes room at once: the tap is answered before the gavel is down. */
export const MAKES_WAY: readonly Key[] = [
  { at: 0, y: 0, o: 1, ease: "in" },
  { at: 130, y: -26, o: 0 },
];

/** The gavel turns around the far end of its handle. `side` is 1 when it comes from the right. */
export const strikes = (side: 1 | -1, k: number): Key[] => [
  { at: 0, x: side * 130 * k, r: side * 46, ease: "out" },
  { at: 100, x: 0, r: side * 64, ease: "in" },
  { at: HIT, r: 0 },
  { at: HIT + 60, r: 0, ease: "out" },
  { at: HIT + 140, r: side * 5, ease: "in" },
  { at: HIT + 230, r: 0 },
];
/** Nobody lost: it knocks, and goes back up. */
export const givesUp = (k: number): Key[] => [...strikes(1, k).slice(0, 3), { at: HIT + 70, r: 0, ease: "in" }, { at: HIT + 230, x: 150 * k, r: 72 }, { at: HIT + 231, o: 0 }];

/** What the beam adds to where it was: down with the blow, then back a little. */
export const tips = (by: number): Key[] => [
  { at: HIT, r: 0, ease: "out" },
  { at: HIT + 110, r: by * 1.16, ease: "inOut" },
  { at: HIT + 210, r: by * 0.94, ease: "inOut" },
  { at: HIT + 320, r: by },
];
/** Struck in the middle: beam, chains and pans go down together. */
export const jolts = (k: number): Key[] => [
  { at: HIT, y: 0, ease: "out" },
  { at: HIT + 60, y: 16 * k, ease: "inOut" },
  { at: HIT + 170, y: -7 * k, ease: "inOut" },
  { at: HIT + 280, y: 0 },
];
/** The weights of the light side jump, and come back. */
export const jumps = (i: number, side: 1 | -1, k: number): Key[] => [
  { at: HIT + 30, y: 0, r: 0, ease: "out" },
  { at: HIT + 250 + i * 18, x: side * (10 + i * 8) * k, y: -(92 + ((i * 37) % 60)) * k, r: (i % 2 ? -1 : 1) * 170, ease: "in" },
  { at: HIT + 520 + i * 12, x: 0, y: 0, r: (i % 2 ? -1 : 1) * 360 },
];
export const raised = (by: number, size: number): Key[] => [
  { at: HIT - 20, y: 0, s: 1, ease: "lift" },
  { at: HIT + 240, y: -by, s: size },
];
export const SHOUTED: readonly Key[] = [
  { at: BLOW.word, s: 1.5, o: 0 },
  { at: BLOW.word + 30, s: 1.4, o: 1, ease: "slam" },
  { at: BLOW.word + 200, s: 1 },
];
/** The colour of whoever lost grows from under the gavel. */
export const spreads = (to: number): Key[] => [
  { at: HIT, s: 0.01, ease: "lift" },
  { at: HIT + 330, s: to },
];

/** One vote: from the foot over the edge of the pan. */
export const THROW = 250;
export const thrown = (dx: number, dy: number, side: 1 | -1, k: number): Key[] => [
  { at: 0, x: dx, y: dy, r: 0, s: 0.9, ease: "out" },
  { at: 140, x: dx * 0.45, y: -74 * k, r: side * 200, s: 1.2, ease: "in" },
  { at: THROW - 20, x: 0, y: 4 * k, r: side * 360, sx: 1.08, sy: 0.88 },
  { at: THROW, x: 0, y: 0, s: 1 },
];

/** Every vote is in: the board says no, and both ways to take one back stand up. */
export const NO = 380;
export const SHAKES_HEAD: readonly Key[] = [0, 7, -7, 5, -3, 0].map((x, i) => ({ at: i * 60, x }));
export const STANDS_UP: readonly Key[] = [
  { at: 0, y: 0, s: 1, ease: "out" },
  { at: 130, y: -12, s: 1.2, ease: "inOut" },
  { at: 260, y: 0, s: 1 },
];
/** A small sign of life before the first vote. */
export const SWAYS: readonly Key[] = [0, 3.4, -2.2, 1.2, 0].map((r, i) => ({ at: i * 330, r, ease: "inOut" as const }));
export const SWAY = 1_320;
