import { bezier, CURVES, type Curve } from "./curves";

/** Where a part is at a moment of its clock. What is not said is as in the key before. */
export interface Key {
  /** ms on the clock. */
  at: number;
  x?: number;
  y?: number;
  /** Degrees, clockwise. */
  r?: number;
  /** Both ways; `sx` and `sy` win over it. */
  s?: number;
  sx?: number;
  sy?: number;
  o?: number;
  /** How it goes from here to the next key. */
  ease?: Curve;
}

/** Keys as one flat list of numbers: at, x, y, r, sx, sy, o, then the four numbers of the curve. */
export function bake(keys: readonly Key[]): number[] {
  const out: number[] = [];
  let last = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };
  for (const key of keys) {
    last = { x: key.x ?? last.x, y: key.y ?? last.y, r: key.r ?? last.r, sx: key.sx ?? key.s ?? last.sx, sy: key.sy ?? key.s ?? last.sy, o: key.o ?? last.o };
    out.push(key.at, last.x, last.y, last.r, last.sx, last.sy, last.o, ...CURVES[key.ease ?? "linear"]);
  }
  return out;
}

export interface Pose {
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
  o: number;
}

/** Before its first key a part is in its first pose, after its last one it stays in the last. */
export function poseAt(track: readonly number[], t: number): Pose {
  "worklet";
  const count = track.length / 11;
  let i = 0;
  while (i < count - 1 && t >= track[(i + 1) * 11]!) i++;
  const a = i * 11;
  const b = Math.min(i + 1, count - 1) * 11;
  const from = track[a]!;
  const span = track[b]! - from;
  const u = span <= 0 || t <= from ? 0 : bezier((t - from) / span, track[a + 7]!, track[a + 8]!, track[a + 9]!, track[a + 10]!);
  const at = (n: number) => track[a + n]! + (track[b + n]! - track[a + n]!) * u;
  return { x: at(1), y: at(2), r: at(3), sx: at(4), sy: at(5), o: at(6) };
}

/** Keys that start later, for things that arrive one after the other. */
export const later = (keys: readonly Key[], ms: number): Key[] => keys.map((key) => ({ ...key, at: key.at + ms }));
