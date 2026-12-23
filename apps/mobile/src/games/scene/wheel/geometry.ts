import { segmentIndexAt } from "@crew/games";
import { bezier } from "../curves";
import { polar, ring, wedge } from "../arcs";
import type { SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";
import { f1, rad } from "../shapes";

export const SPIN = { wind: 170, rock: 230, length: 3_680, turns: 5, calm: 600 } as const;
export const RESULT = { length: 800, unlock: 700, slip: 470, dock: 660 } as const;

/** Below this many people, the names come back so that a slice never is half a disc. Same odds: nobody gets more. */
const MANY = 3;
/** From so many slices on, a name is written along its radius. */
const RADIAL = 8;
export const copiesOf = (players: number): number => (players <= MANY ? Math.ceil(6 / Math.max(1, players)) : 1);

export interface WheelLayout {
  cx: number;
  cy: number;
  /** Rim, slices, and the slice that was lifted out. */
  rim: number;
  slices: number;
  lifted: number;
  hub: number;
  /** Scale of the pointer and the words, 1 at 184 px of radius. */
  k: number;
  /** Where the pointer turns. */
  pivot: number;
  board: { y: number; height: number; width: number };
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** Everything about the machine, from the room there is. */
export function wheelLayout(frame: SceneFrame): WheelLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const across = wide ? width * 0.5 : width;
  const above = (low ? 46 : 58) * Math.max(1, scale);
  const slip = low ? 84 : 98;
  const board = wide ? 28 : Math.round((low ? 30 : 38) * Math.max(1, scale));
  const under = 8 + board + 8 + (wide ? 0 : slip + 10);
  const rim = Math.max(56, Math.min(across / 2 - 9, (room - above - under) / 2));
  const extra = Math.max(0, room - above - under - 2 * rim);
  const cx = across / 2;
  const cy = head + above + rim + extra * 0.45;
  const k = rim / 184;
  const y = cy + rim + 8 + extra * 0.2;
  const slipWidth = Math.min(620, wide ? width - across - 24 : width - 28);
  return {
    cx,
    cy,
    rim,
    slices: rim * 0.875,
    lifted: Math.min(cy - head - 4, rim * 1.36),
    hub: rim * 0.215,
    k,
    pivot: cy - rim - 22 * k,
    board: { y, height: board, width: rim * 1.35 },
    slip: { left: wide ? across : (width - slipWidth) / 2 - 2, width: slipWidth, bottom: height - base + 12, maxHeight: wide ? room - 20 : base - y - board - 4 + rim * 0.5 },
  };
}

export interface Landing {
  /** Slice of the drawing under the pointer. */
  slot: number;
  /** Where the pointer is inside it, 0 to 1. */
  share: number;
  /** Angle of a slice. */
  size: number;
}

/** The engine decides who, on one slice each; the drawing says it on its own slices. */
export function landing(targetDeg: number, players: number): Landing {
  const size = 360 / players;
  const under = (((360 - (targetDeg % 360)) % 360) + 360) % 360;
  const index = segmentIndexAt(targetDeg, players);
  const copies = copiesOf(players);
  return { slot: index + (Math.floor(under * 7) % copies) * players, share: under / size - index, size: size / copies };
}

/** Angle at which the drawing stops, whole turns after `from`. */
export function stopAngle({ slot, share, size }: Landing, from: number): number {
  let to = -(slot + share) * size;
  while (to < from + SPIN.turns * 360) to += 360;
  return to;
}

/** Pegs on the rim: as many as slices, or more, so that the pointer always has something to click on. */
export function pegsOf(slices: number): number {
  let pegs = slices;
  while (pegs < 18) pegs += slices;
  return pegs;
}

const STEP_MS = 1000 / 60;

export interface SpinTrack {
  /** Angle of the wheel and bend of the pointer, one per frame at 60 Hz. */
  angles: number[];
  bends: number[];
}

/** The whole spin, worked out before it starts: pulled back, let go, slowed down, rocked back on the last peg. */
export function spinTrack(from: number, to: number, size: number, pegs: number): SpinTrack {
  const peg = 360 / pegs;
  const settled = SPIN.length - SPIN.rock;
  const over = Math.min(1.3, size * 0.05);
  const angleAt = (t: number) => {
    if (t < SPIN.wind) return from - 9 * Math.sin((t / SPIN.wind) * (Math.PI / 2));
    if (t < settled) return from - 9 + (to + over - from + 9) * (1 - (1 - (t - SPIN.wind) / (settled - SPIN.wind)) ** 2.5);
    return to + over * (0.5 + 0.5 * Math.cos(((t - settled) / SPIN.rock) * Math.PI));
  };
  const angles: number[] = [];
  const bends: number[] = [];
  let bend = 0;
  let speed = 0;
  const dt = STEP_MS / 4;
  const frames = Math.round(SPIN.length / STEP_MS);
  for (let i = 0; i <= frames * 4; i++) {
    const angle = angleAt(Math.min(i * dt, SPIN.length));
    const q = (((angle / peg) % 1) + 1) % 1;
    const push = q < 0.42 ? 27 * (q / 0.42) : 0;
    speed += ((-bend * 7200 - speed * 60) * dt) / 1000;
    bend += (speed * dt) / 1000;
    if (push > bend) {
      bend = push;
      speed = 0;
    }
    bend = Math.max(-9, bend);
    if (i % 4 === 0) {
      angles.push(angle);
      bends.push(bend);
    }
  }
  angles.splice(-2, 2, to, to);
  return { angles, bends };
}

/** Reads a track between its frames. */
export function sampleAt(track: readonly number[], t: number): number {
  "worklet";
  const last = track.length - 1;
  if (last < 0) return 0;
  const at = Math.max(0, Math.min(last, (t / 1000) * 60));
  const i = Math.min(last, Math.floor(at));
  const a = track[i]!;
  return a + (track[Math.min(last, i + 1)]! - a) * (at - i);
}

/** The waiting wheel gives a small tug; the pointer follows. */
export function tug(t: number): number {
  "worklet";
  if (t <= 0 || t >= 1100) return 0;
  return 1.6 * Math.sin((t / 1100) * Math.PI * 4) * (1 - bezier(t / 1100, 0.2, 0.4, 0.6, 1));
}

export interface SliceName {
  size: number;
  /** Radius of the line it stands on, or of its first letter when it is written along the radius. */
  radius: number;
  radial: boolean;
}

/** The largest name that holds on a slice. */
export function sliceName(name: string, size: number, slices: number, { rim, slices: r, hub, k }: Pick<WheelLayout, "rim" | "slices" | "hub" | "k">): SliceName {
  const half = rad(size / 2);
  if (slices >= RADIAL) {
    const first = r - 9;
    let z = Math.min(34 * Math.max(1, k), rim * 0.19);
    for (; z > 6; z -= 0.5) {
      const long = textWidth(name, "numeral", z);
      if (long <= first - hub - 7 && z * 0.78 <= 2 * (first - long) * Math.tan(half) * 0.98) break;
    }
    return { size: z, radius: first, radial: true };
  }
  let z = 58 * Math.max(1, k);
  let radius = 0;
  for (; z > 9; z -= 0.5) {
    radius = r * 0.9 - 0.7 * z;
    if (textWidth(name, "numeral", z) <= 2 * half * radius * 0.71) break;
  }
  return { size: z, radius, radial: false };
}

export interface Lifted {
  /** The slice as it stands out, and its side in the shade. */
  shape: string;
  shade: string;
  name: SliceName;
  /** From the slice it was to what it becomes. */
  from: { sx: number; sy: number };
}

/**
 * The slice that was chosen, out of the wheel. A short name makes a plain fan; a long one, or a thin slice, ends in
 * a crown outside the wheel, so that it hides nobody.
 */
export function liftedSlice(name: string, size: number, layout: WheelLayout, width: number): Lifted {
  const { lifted: R, slices, k, cx } = layout;
  const base = size / 2;
  const widest = (Math.asin(Math.min(0.98, (Math.min(cx, width - cx) - 8) / R)) * 180) / Math.PI;
  const fan = Math.max(base, 32.5);
  const cap = 108 * Math.max(1, k);
  // An accent stands above its capital: it must not slide under the tip of the pointer.
  const over = /[\u0300-\u036f]/.test(name.normalize("NFD")) ? 0.86 : 0.74;
  let z = cap;
  let radius = 0;
  for (; z > 14; z -= 0.5) {
    radius = R - 18 * Math.min(1, k) - over * z;
    if (radius > R * 0.42 && textWidth(name, "numeral", z) <= 2 * rad(fan) * (radius + z * 0.1) * 0.86) break;
  }
  if (base >= 20 && z >= 46 * Math.min(1, k)) {
    return {
      shape: wedge(-fan, fan, R),
      shade: wedge(fan - 6, fan, R - 1) + wedge(-fan, fan, R * 0.36),
      name: { size: z, radius, radial: false },
      from: { sx: ((slices / R) * Math.sin(rad(Math.min(89, base)))) / Math.sin(rad(fan)), sy: slices / R },
    };
  }
  const thin = Math.min(base, 24);
  let crown = thin;
  z = Math.min(R - slices - 10, 66 * Math.max(1, k)) / 0.98;
  for (; z > 14; z -= 0.5) {
    radius = R - 12 - over * z;
    crown = ((textWidth(name, "numeral", z) / 2 + 20) / (radius + z * 0.1)) * (180 / Math.PI);
    if (crown <= widest - 1) break;
  }
  crown = Math.max(crown, thin + 4);
  const foot = radius - 0.24 * z - 4;
  const p = (degrees: number, r: number) => polar(degrees, r).map(f1).join(" ");
  const arc = (r: number, sweep: 0 | 1, to: string) => `A${f1(r)} ${f1(r)} 0 0 ${sweep} ${to}`;
  return {
    shape: `M0 0L${p(-thin, foot)}${arc(foot, 0, p(-crown, foot))}L${p(-crown, R)}${arc(R, 1, p(crown, R))}L${p(crown, foot)}${arc(foot, 0, p(thin, foot))}Z`,
    shade: `M0 0L${p(thin - Math.min(6, thin * 0.35), foot + 1)}L${p(thin, foot + 1)}Z${ring(crown - 3, crown, R - 1, foot + 1)}${wedge(-thin, thin, R * 0.3)}`,
    name: { size: z, radius, radial: false },
    from: { sx: ((slices / R) * Math.sin(rad(Math.min(89, base)))) / Math.sin(rad(Math.max(thin, 8))), sy: slices / R },
  };
}

/** The sentence on the board under the wheel, as large as it holds. */
export function boardText(text: string, layout: WheelLayout, width: number): { size: number; width: number } {
  const room = Math.min(width, 2 * Math.min(layout.cx, width - layout.cx)) - 24;
  const size = fitSize(text, "title", layout.board.height * 0.66, room - 36);
  return { size, width: Math.min(room, Math.max(layout.board.width, textWidth(text, "title", size) + 44)) };
}
