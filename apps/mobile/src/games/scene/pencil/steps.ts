import type { Key } from "../keys";

/** Degrees a cover turns by over its rings, and how long that takes. */
export const COVER = { up: 96, opens: 230, shuts: 170 } as const;

/** The next pad comes up from under the table, then its pencil rolls in. */
export const ARRIVE = 420;
export const padComes = (by: number): Key[] => [{ at: 0, y: by, r: 5, ease: "out" }, { at: 230, y: -8, r: 0, ease: "inOut" }, { at: 290, y: 0 }];
export const pencilComes = (by: number, turn: number): Key[] => [{ at: 120, x: by, r: turn, ease: "out" }, { at: 330, x: -14, ease: "inOut" }, { at: ARRIVE, x: 0 }];

/** The clock starts: the pencil goes up to its place, the sheet takes the whole width. */
export const GO = 320;
interface From {
  x: number;
  y: number;
  r?: number;
  sx: number;
  sy: number;
}
export const padGrows = (from: From): Key[] => [{ at: 0, ...from, ease: "out" }, { at: 220, x: 0, y: 0, sx: 1, sy: 1 }];
export const pencilRises = (from: From): Key[] => [{ at: 0, ...from, ease: "out" }, { at: 250, x: 0, y: -4, r: 1, sx: 1, sy: 1, ease: "inOut" }, { at: GO - 10, y: 0, r: 0 }];
/** One second less. */
export const NOTCH = 120;
/** The last ten seconds shake it. */
export const SHAKE = 190;
export const SHAKES: readonly Key[] = [0, -2.4, 2, -1, 0].map((y, i) => ({ at: (i * SHAKE) / 4, y, r: y * 0.2 }));
/** Seconds left when a crack opens. */
export const CRACKS = [10, 6, 2.5] as const;

/** Somebody found it: ms on that clock. */
export const FOUND = { falls: 250, pin: 440, board: 560, lands: 740, points: 740, dock: 760, lock: 880, length: 900 } as const;
/** The empty pad goes, once its sheet is off. */
export const padFalls = (at: number, by: number): Key[] => [{ at, y: 0, ease: "fall" }, { at: at + 210, y: by, r: 4 }, { at: at + 211, o: 0 }];
/** Off the rings from the right, then to the wall. `k`: how much bigger it is on the pad. */
export const tears = (from: { x: number; y: number }, k: number): Key[] => [
  { at: 0, ...from, s: k, r: 0 },
  { at: 48, ease: "in" },
  { at: 180, x: from.x - 6, y: from.y + 16, r: 6, ease: "inOut" },
  { at: 264, x: from.x + 4, y: from.y + 44, r: -5, ease: "flip" },
  { at: 412, x: 0, y: -12, r: 3, s: 1.04, ease: "inOut" },
  { at: 480, y: 0, r: PINNED, s: 1 },
];
/** Degrees of a sheet that hangs by one pin. */
export const PINNED = -2.5;
export const wordComes = (at: number): Key[] => [{ at, o: 0 }, { at: at + 120, o: 1 }];
export const pinGoesIn: readonly Key[] = [
  { at: FOUND.pin, y: -300, s: 2.4, o: 0 },
  { at: FOUND.pin + 3, o: 1, ease: "in" },
  { at: FOUND.pin + 105, y: 5, s: 1, ease: "out" },
  { at: FOUND.pin + 150, y: 0 },
];
export const boardLands: readonly Key[] = [
  { at: FOUND.board, y: 60, s: 1.2, r: 4, o: 0, ease: "slam" },
  { at: FOUND.board + 40, o: 1, y: 44, s: 1.15, r: 3, ease: "slam" },
  { at: FOUND.lands, y: 0, s: 1, r: 0 },
];

/** Nobody did: the pencil bends for so long, then it breaks. */
export const BREAK = 260;
export const BROKEN = { title: BREAK + 200, slip: BREAK + 380, dock: 880, lock: 960, length: 900 } as const;
interface Small {
  x: number;
  y: number;
  s: number;
}
/** Whole: it swells, and it bends. */
export const swells = (from: Small): Key[] => [
  { at: 0, ...from, r: 0, ease: "inOut" },
  { at: 150, x: 0, y: 0, s: 1, ease: "inOut" },
  { at: BREAK - 1, y: 14, sy: 0.94, sx: 1.01 },
  { at: BREAK, o: 0 },
];
/** The half with the name stays. */
export const halfStays: readonly Key[] = [
  { at: BREAK - 1, y: 16, r: 9, o: 0 },
  { at: BREAK, o: 1, ease: "burst" },
  { at: 374, x: -46, y: -60, r: -26, ease: "fall" },
  { at: 520, x: 0, y: 0, r: 7 },
];
/** The point comes at the table, then drops beside it. */
export const pointFlies = (rest: Small): Key[] => [
  { at: BREAK - 1, y: 16, r: -9, o: 0 },
  { at: BREAK, o: 1, ease: "burst" },
  { at: 374, x: 70, y: -130, r: 60, s: 1.6, ease: "fall" },
  { at: 520, x: rest.x, y: rest.y, s: rest.s, r: -16 },
];
/** What was drawn stays on the pad until then. */
export const inkGoes: readonly Key[] = [{ at: BREAK, o: 1 }, { at: BREAK + 1, o: 0 }];
export const bursts: readonly Key[] = [
  { at: BREAK - 1, s: 0.2, o: 0 },
  { at: BREAK, s: 0.6, o: 1, ease: "burst" },
  { at: BREAK + 150, s: 1.25, r: 8, ease: "in" },
  { at: BREAK + 245, s: 0.3, r: 12 },
  { at: BREAK + 246, o: 0 },
];
/** x, y, length and turn of each splinter. */
export const SPLINTERS = [[-120, -150, 34, 40], [-60, -210, 24, -60], [20, -230, 40, 20], [90, -190, 26, 70], [140, -120, 34, -30], [-150, -60, 22, 80], [60, 90, 26, -50], [-40, 110, 30, 30]] as const;
export const splinterFlies = (i: number, down: number): Key[] => {
  const [x, y, , turn] = SPLINTERS[i]!;
  const near = i === 2 || i === 6;
  return [
    { at: BREAK - 1, o: 0 },
    { at: BREAK, o: 1, ease: "burst" },
    { at: BREAK + 200, x, y, r: turn * 3, s: near ? 2 : 1.1, ease: "fall" },
    { at: BREAK + 480, x: x * 1.8, y: down, r: turn * 7, s: near ? 3.4 : 1.1 },
    { at: BREAK + 481, o: 0 },
  ];
};
export const sheetSlides = (from: { x: number; y: number }, k: number): Key[] => [
  { at: BREAK - 1, ...from, s: k, o: 0 },
  { at: BREAK, o: 1, ease: "out" },
  { at: BREAK + 230, x: 0, y: 0, s: 1, r: 1.5 },
];
export const titleSlams: readonly Key[] = [
  { at: BROKEN.title, s: 1.3, o: 0 },
  { at: BROKEN.title + 30, s: 1.24, o: 1, ease: "slam" },
  { at: BROKEN.title + 180, s: 1 },
];

// ---- a room

/** This phone has found it: slammed on the foot of the sheet. */
export const BAND = 240;
export const bandLands: readonly Key[] = [
  { at: 0, y: -60, s: 1.5, r: -6, o: 0 },
  { at: 20, o: 1, ease: "slam" },
  { at: 180, y: 0, s: 0.97, r: 0, ease: "out" },
  { at: BAND, s: 1 },
];
/** Nearly the word: stamped across the sheet, then gone. */
export const STAMP = 1_300;
export const stampFalls: readonly Key[] = [
  { at: 0, s: 1.4, r: -4, o: 0 },
  { at: 20, o: 1, ease: "slam" },
  { at: 150, s: 1 },
  { at: STAMP - 160, o: 1 },
  { at: STAMP - 1, o: 0 },
];
/** A wrong one: the field says no. */
export const NO = 180;
export const saysNo: readonly Key[] = [{ at: 0, x: 0, ease: "out" }, { at: 45, x: 7, ease: "inOut" }, { at: 110, x: -6, ease: "inOut" }, { at: NO, x: 0 }];
/** Once the sheet hangs: why it is over, then what everybody earns, one after the other. */
export const REVEAL = { reason: 560, gains: 640, each: 50, length: 1_200 } as const;
export const gainRises = (i: number): Key[] => {
  const at = REVEAL.gains + i * REVEAL.each;
  return [{ at, y: 30, o: 0, ease: "out" }, { at: at + 150, y: -3, o: 1, ease: "inOut" }, { at: at + 200, y: 0 }];
};
/** The last ones first: the longest pencil comes in when everybody is looking. */
export const SCORES = 1_300;
export const scoreSlides = (i: number, count: number, width: number): Key[] => {
  const at = 120 + (count - 1 - i) * 70;
  return [{ at: 0, x: -width }, { at, x: -width, ease: "out" }, { at: at + 340, x: 10, ease: "inOut" }, { at: at + 420, x: 0 }];
};
