import type { Key } from "../keys";

/** A helmet comes out of its molehill, once the one before has gone down. */
export const SURFACE = 480;
export const surfaces = (by: number): Key[] => [{ at: 0, y: by, r: -6 }, { at: 170, y: by, r: -6, ease: "out" }, { at: 350, y: -20, r: 3, ease: "inOut" }, { at: SURFACE, y: 0, r: 0 }];
/** It has something under it. */
export const FIDGET = 640;
export const FIDGETS: readonly Key[] = [{ at: 0, y: 0, r: 0, ease: "out" }, { at: 110, y: -9, r: -2.5, ease: "inOut" }, { at: 230, y: 2, r: 1.5, ease: "inOut" }, { at: 380, y: -6, r: 2, ease: "inOut" }, { at: FIDGET, y: 0, r: 0 }];
/** The light leaves the lamp in one piece: never a beam without its end. */
export const LIGHT = 180;
export const lights = (at: number): Key[] => [{ at: at - 1, s: 0.12, o: 0 }, { at, o: 1, ease: "out" }, { at: at + 110, s: 1.03, ease: "inOut" }, { at: at + LIGHT, s: 1 }];

/** The talk: something pulls the carrot down, one jerk a second. */
export const JERK = 260;
export const jerks = (from: number, to: number, side: 1 | -1): Key[] => [{ at: 0, y: from, r: 0, ease: "out" }, { at: 90, y: to + 7, r: side * 2, ease: "inOut" }, { at: 170, y: to - 2, r: side * -0.8, ease: "inOut" }, { at: JERK, y: to, r: 0 }];
export const SPROUT = 420;
export const sprouts = (sink: number): Key[] => [{ at: 0, y: sink }, { at: 90, y: sink, ease: "out" }, { at: 300, y: -16, ease: "inOut" }, { at: SPROUT, y: 0 }];
export const soilRises = (room: number): Key[] => [{ at: 0, y: room, ease: "out" }, { at: 180, y: 0 }];

/** The garden: the ground first, then the signs, one after the other. */
export const GARDEN = 440;
export const planted = (i: number): Key[] => {
  const at = 90 + Math.min(i, 9) * 16;
  return [{ at, y: 60, o: 0, ease: "out" }, { at: at + 1, o: 1, ease: "out" }, { at: at + 130, y: -6, ease: "inOut" }, { at: at + 200, y: 0 }];
};

/** ms on the clock of an accusation. */
export const DIG = { falls: 60, shovel: 200, bites: 340, levers: 390, out: 450, paws: 590, light: 660, title: 640, note: 720, slip: 800, dock: 940, lock: 1_080, length: 1_200 } as const;
export const signPressed: readonly Key[] = [{ at: 0, y: 0, s: 1, ease: "out" }, { at: 45, y: 7, s: 0.96, ease: "inOut" }, { at: 100, y: 0, s: 1 }];
export const gardenFalls = (by: number): Key[] => [{ at: DIG.falls, y: 0, ease: "fall" }, { at: DIG.falls + 210, y: by }, { at: DIG.falls + 211, o: 0 }];
export const moundRises = (by: number): Key[] => [{ at: 70, y: by, ease: "out" }, { at: 220, y: -7, ease: "inOut" }, { at: 280, y: 0, ease: "out" }, { at: DIG.bites, y: 0, ease: "out" }, { at: DIG.bites + 50, y: 6, ease: "inOut" }, { at: DIG.bites + 130, y: 0 }];
/** The sign of whoever is accused. It is thrown away by a mole; for the others it only leans. */
export const signStands = (by: number, thrown: boolean): Key[] => [
  { at: 69, y: by, r: 0, ease: "out" },
  { at: 200, y: 0, ease: "inOut" },
  ...(thrown
    ? ([{ at: DIG.levers, r: 3, ease: "in" }, { at: DIG.levers + 210, x: -230, y: -330, r: -160, s: 1.7 }, { at: DIG.levers + 211, o: 0 }] satisfies Key[])
    : ([{ at: DIG.levers, r: 0, ease: "out" }, { at: DIG.levers + 90, r: -15, ease: "inOut" }, { at: DIG.levers + 210, r: -6, ease: "inOut" }, { at: DIG.levers + 300, r: -9 }] satisfies Key[])),
];
/** Falls, bites, levers, goes. */
export const digs = (height: number, width: number): Key[] => [
  { at: DIG.shovel - 1, x: 96, y: -height, r: 16, o: 0 },
  { at: DIG.shovel, o: 1, ease: "in" },
  { at: DIG.bites, x: 26, y: 0, r: 8, ease: "out" },
  { at: DIG.levers, x: 26, y: -3, r: 8, ease: "in" },
  { at: DIG.levers + 70, x: 36, y: -22, r: 44, ease: "in" },
  { at: DIG.levers + 210, x: width, y: -170, r: 125 },
  { at: DIG.levers + 211, o: 0 },
];
/** Out of the ground, too high, down on its edge. */
export const popsOut = (at: number, by: number): Key[] => [{ at: at - 1, y: by, r: -8, o: 0 }, { at, o: 1, ease: "out" }, { at: at + 140, y: -32, r: 4, ease: "inOut" }, { at: at + 240, y: 3, r: 0, ease: "inOut" }, { at: at + 290, y: 0 }];
export const bootLands = (by: number): Key[] => [{ at: DIG.out - 1, x: -80, y: by, r: -120, o: 0 }, { at: DIG.out, o: 1, ease: "out" }, { at: DIG.out + 190, x: -20, y: -92, r: -12, ease: "in" }, { at: DIG.out + 320, x: 0, y: 5, r: 9, ease: "out" }, { at: DIG.out + 400, y: 0 }];
export const grips = (i: number): Key[] => {
  const at = DIG.paws + i * 26;
  return [{ at: at - 1, y: 54, o: 0 }, { at, o: 1, ease: "out" }, { at: at + 80, y: -15, ease: "inOut" }, { at: at + 140, y: 0 }];
};
export const slams = (at: number): Key[] => [{ at: at - 1, s: 1.26, o: 0 }, { at, o: 1, ease: "slam" }, { at: at + 170, s: 1 }];
export const noteLands = (at: number): Key[] => [{ at: at - 1, y: -24, s: 1.05, o: 0 }, { at, o: 1, ease: "slam" }, { at: at + 160, y: 0, s: 1 }];

/** Clods: where each one goes, how big it is, how much it turns. Two of them come at whoever looks. */
export const CLODS = [
  { x: -150, y: -150, r: 22, turn: -30, near: false },
  { x: -108, y: -220, r: 16, turn: 40, near: false },
  { x: -44, y: -260, r: 20, turn: 15, near: false },
  { x: 60, y: -250, r: 24, turn: -25, near: true },
  { x: 126, y: -200, r: 18, turn: 60, near: false },
  { x: 168, y: -120, r: 22, turn: 20, near: false },
  { x: -176, y: -70, r: 18, turn: 70, near: true },
  { x: 20, y: -190, r: 13, turn: 10, near: false },
] as const;
export const thrown = (i: number, down: number): Key[] => {
  const { x, y, turn, near } = CLODS[i]!;
  const at = DIG.out - 60;
  return [{ at: at - 1, o: 0 }, { at, x: 0, y: 0, o: 1, ease: "burst" }, { at: at + 240, x, y, r: turn * 2, s: near ? 1.7 : 1, ease: "in" }, { at: at + 540, x: x * 1.7, y: down, r: turn * 5, s: near ? 3.2 : 1.1 }, { at: at + 541, o: 0 }];
};
/** The moles wave, now and then: one hand, then the other. */
export const WAVE = 560;
export const waves = (i: number): Key[] => [{ at: i * 90, y: 0, r: 0, ease: "out" }, { at: i * 90 + 100, y: -9, r: 5, ease: "inOut" }, { at: i * 90 + 220, y: 0, r: 0 }];
