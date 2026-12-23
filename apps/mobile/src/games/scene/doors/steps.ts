import type { TruthDareKind, TruthDareState } from "@crew/games";
import type { Key } from "../keys";

/** Which door: truth on the left, dare on the right. */
export type Side = 0 | 1;
export const sideOf = (kind: TruthDareKind): Side => (kind === "truth" ? 0 : 1);

/**
 * What the drawing goes through when the engine moves: one door opens and the other breaks, a refusal shuts them and
 * boards them up, a card that is done shuts them for the next person, the boards fall for the next person.
 */
export type Move = "rests" | "opens" | "refuses" | "shuts" | "frees";

export interface DoorStep {
  state: TruthDareState;
  move: Move;
  /** Counts the moves: one clock plays while the other is already back at 0. */
  n: number;
  /** The door the card came out of. */
  side: Side;
  /** The state before, for what leaves. */
  before: TruthDareState | null;
}

export const firstStep = (state: TruthDareState): DoorStep => ({ state, move: "rests", n: 0, side: state.current ? sideOf(state.current.kind) : 0, before: null });

export function doorAfter(step: DoorStep, state: TruthDareState): DoorStep {
  const from = step.state;
  const go = (move: Move, side: Side): DoorStep => ({ state, move, side, n: step.n + 1, before: from });
  if (from.phase === "choose" && state.phase === "card" && state.current) return go("opens", sideOf(state.current.kind));
  if (from.phase === "card" && state.phase === "refused") return go("refuses", step.side);
  if (from.phase === "card" && state.phase === "choose") return go("shuts", step.side);
  if (from.phase === "refused" && state.phase === "choose") return go("frees", step.side);
  // Somebody left or arrived: the same picture, perhaps with another name on it.
  return { ...step, state };
}

/** ms: the handle turns, the other door goes, the card comes out. */
const BREAK = 170;
export const OPEN = { hit: BREAK, card: 260, dock: 560, lock: 1_000, length: 760 } as const;
/** The card goes back in, the doors slam, three boards are nailed across them, the bill lands on top. */
const SLAM = 230;
const NAILS = [SLAM + 90, SLAM + 170, SLAM + 260] as const;
export const REFUSE = { slam: SLAM, nails: NAILS, slip: SLAM + 400, dock: SLAM + 560, lock: 1_200, length: SLAM + 640 } as const;
export const SHUT = { slam: 290, dock: 300, length: 560 } as const;
export const FREE = { dock: 260, length: 460 } as const;
export const LENGTH: Record<Move, number> = { rests: 0, opens: OPEN.length, refuses: REFUSE.length, shuts: SHUT.length, frees: FREE.length };

const REST: readonly Key[] = [{ at: 0 }];
/** Degrees of a door that is open: past its edge, against the wall outside. */
export const WIDE_OPEN = 106;

/** A door on its hinge, in degrees; `r` is the angle, towards us. */
export function swings(move: Move, chosen: boolean): readonly Key[] {
  if (!chosen) return REST;
  if (move === "opens") return [{ at: 0, r: 0, ease: "out" }, { at: 90, r: 7, ease: "inOut" }, { at: BREAK - 20, r: 0, ease: "fall" }, { at: BREAK + 230, r: WIDE_OPEN + 6, ease: "inOut" }, { at: BREAK + 330, r: WIDE_OPEN }];
  if (move === "refuses") return [{ at: 0, r: WIDE_OPEN }, { at: 70, r: WIDE_OPEN, ease: "in" }, { at: SLAM, r: 0, ease: "out" }, { at: SLAM + 50, r: 8, ease: "in" }, { at: SLAM + 110, r: 0 }];
  if (move === "shuts") return [{ at: 0, r: WIDE_OPEN }, { at: 110, r: WIDE_OPEN, ease: "in" }, { at: SHUT.slam, r: 0, ease: "out" }, { at: SHUT.slam + 60, r: 7, ease: "in" }, { at: SHUT.slam + 130, r: 0 }];
  return REST;
}

/** A new door comes down in the place of the broken one, like a shutter. */
export function shutter(move: Move, height: number): readonly Key[] {
  if (move === "refuses") return [{ at: 0, y: -height - 20 }, { at: 40, y: -height - 20, ease: "in" }, { at: SLAM - 10, y: 0, ease: "out" }, { at: SLAM + 45, y: -9, ease: "in" }, { at: SLAM + 100, y: 0 }];
  if (move === "shuts") return [{ at: 0, y: -height - 20 }, { at: 90, y: -height - 20, ease: "in" }, { at: SHUT.slam - 10, y: 0, ease: "out" }, { at: SHUT.slam + 55, y: -10, ease: "in" }, { at: SHUT.slam + 120, y: 0 }];
  return REST;
}

/** The frame takes each blow. */
export function shakes(move: Move, side: Side): readonly Key[] {
  const way = side ? -1 : 1;
  if (move === "opens") return [{ at: BREAK - 10, x: 0, ease: "out" }, { at: BREAK + 40, x: 8 * way, ease: "inOut" }, { at: BREAK + 100, x: -4 * way, ease: "inOut" }, { at: BREAK + 160, x: 0 }];
  if (move === "refuses") return [{ at: SLAM - 10, y: 0 }, { at: SLAM + 20, y: 7 }, { at: SLAM + 80, y: 0 }, ...NAILS.flatMap((at, i): Key[] => [{ at, y: 0 }, { at: at + 18, y: 4 + 2 * i, r: (i % 2 ? -1 : 1) * 0.5 }, { at: at + 62, y: 0, r: 0 }])];
  if (move === "shuts") return [{ at: SHUT.slam - 10, y: 0 }, { at: SHUT.slam + 25, y: 6 }, { at: SHUT.slam + 100, y: 0 }];
  return REST;
}

/** The card, from the doorway at `dx` from its place, straight at the table. */
export const comesOut = (dx: number, dy: number): Key[] => [
  { at: OPEN.card - 2, x: dx, y: dy, sx: 0.26, sy: 0.7, o: 0 },
  { at: OPEN.card, x: dx, y: dy, sx: 0.28, sy: 0.72, o: 1, ease: "out" },
  { at: OPEN.card + 210, x: 0, y: 0, s: 1.05, r: 1, ease: "inOut" },
  { at: OPEN.card + 330, s: 1, r: 0 },
];
export const goesIn = (dx: number, dy: number): Key[] => [
  { at: 0, s: 1, ease: "in" },
  { at: 130, x: dx, y: dy, sx: 0.26, sy: 0.7 },
  { at: 131, o: 0 },
];
export const fliesOff = (width: number): Key[] => [
  { at: 0, x: 0, ease: "in" },
  { at: 190, x: width * 1.15, y: -40, r: 15 },
  { at: 191, o: 0 },
];

/** Three boards: each comes down from in front of the screen. */
export const nailed = (i: number): Key[] => {
  const at = NAILS[i]!;
  return [
    { at: at - 91, s: 1.9, y: -60, r: i % 2 ? 9 : -9, o: 0 },
    { at: at - 90, s: 1.9, y: -60, r: i % 2 ? 9 : -9, o: 1, ease: "in" },
    { at, s: 1, y: 0, r: 0, ease: "out" },
    { at: at + 40, s: 0.97, ease: "inOut" },
    { at: at + 90, s: 1 },
  ];
};
export const unnailed = (i: number, floor: number): Key[] => [
  { at: i * 34, y: 0, r: 0, ease: "in" },
  { at: i * 34 + 260, y: floor, x: (i - 1) * 30, r: (i % 2 ? -1 : 1) * 24 },
  { at: i * 34 + 261, o: 0 },
];

/** The name on the lintel turns over: the old one folds, the next one opens. */
export const folds = (at: number): Key[] => [{ at, sy: 1, ease: "in" }, { at: at + 100, sy: 0 }, { at: at + 101, o: 0 }];
export const unfolds = (at: number): Key[] => [{ at: at + 99, sy: 0, o: 0 }, { at: at + 100, sy: 0, o: 1, ease: "out" }, { at: at + 210, sy: 1.07, ease: "inOut" }, { at: at + 280, sy: 1 }];

/** Something behind a door knocks while the table hesitates. */
export const KNOCK = 460;
export const KNOCKS: readonly Key[] = [{ at: 0, r: 0, ease: "out" }, { at: 80, r: 7, ease: "in" }, { at: 170, r: 0 }, { at: 200, r: 0, ease: "out" }, { at: 280, r: 5, ease: "in" }, { at: KNOCK, r: 0 }];

/** The door nobody chose, in pieces: corners in shares of its width and height, then how each one falls. */
export interface Shard {
  points: readonly (readonly [number, number])[];
  x: number;
  turn: number;
  big: number;
}
const A = { a: [0, 0], b: [0.46, 0], c: [1, 0], d: [1, 0.34], e: [1, 0.72], f: [1, 1], g: [0.4, 1], h: [0, 1], i: [0, 0.66], j: [0, 0.3], m: [0.52, 0.3], n: [0.36, 0.62], o: [0.7, 0.66] } as const;
const piece = (corners: string, x: number, turn: number, big = 1): Shard => ({ points: [...corners].map((c) => A[c as keyof typeof A]), x, turn, big });
export const SHARDS: readonly Shard[] = [piece("abmj", -60, -34), piece("bcdm", 50, 28, 1.35), piece("mdeo", 90, 52), piece("jmni", -84, -46), piece("mon", 10, 20), piece("ingh", -40, -18, 1.35), piece("nofg", 30, 24), piece("oef", 70, 40)];
export const shatters = ({ x, turn, big }: Shard, i: number, floor: number): Key[] => [
  { at: BREAK - 1, o: 0 },
  { at: BREAK, o: 1, ease: "out" },
  { at: BREAK + 120, x: x * 0.6, y: -34 + i * 5, r: turn * 0.5, s: big, ease: "in" },
  { at: BREAK + 340 + i * 14, x: x * 1.5, y: floor, r: turn * 1.7, s: big * big },
  { at: BREAK + 341 + i * 14, o: 0 },
];
/** Its lock or its wheel comes off and flies past, larger and larger. */
export const comesOff = (side: Side): Key[] => [
  { at: BREAK - 1, o: 0 },
  { at: BREAK, o: 1, ease: "out" },
  { at: BREAK + 170, x: (side ? 1 : -1) * 34, y: -80, s: 1.9, r: (side ? 1 : -1) * 150, ease: "in" },
  { at: BREAK + 400, x: (side ? 1 : -1) * 120, y: 460, s: 2.6, r: (side ? 1 : -1) * 330 },
  { at: BREAK + 401, o: 0 },
];
export const lands: readonly Key[] = [{ at: BREAK + 279, o: 0 }, { at: BREAK + 280, y: 60, o: 1, ease: "out" }, { at: BREAK + 400, y: -6, ease: "inOut" }, { at: BREAK + 480, y: 0 }];
export const sweptAway: readonly Key[] = [{ at: 0, y: 0, ease: "in" }, { at: 150, y: 130 }, { at: 151, o: 0 }];
