import { clamp, lerp, seg } from "../shapes";
import { MOUTH, R } from "./geometry";

// Every movement of the bomb is a pure function of its own clock, in ms: nothing depends on the frame
// before, so a tap, a resize or a dropped frame never leaves it halfway. Runs on the UI thread.

function bezier(x: number, a: number, b: number, c: number, d: number): number {
  "worklet";
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let low = 0;
  let high = 1;
  let t = x;
  for (let i = 0; i < 14; i++) {
    const v = 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * c + t * t * t;
    if (v < x) low = t;
    else high = t;
    t = (low + high) / 2;
  }
  return 3 * (1 - t) * (1 - t) * t * b + 3 * (1 - t) * t * t * d + t * t * t;
}
export const easeOut = (x: number): number => {
  "worklet";
  return bezier(x, 0.2, 0.8, 0.2, 1);
};
export const easeIn = (x: number): number => {
  "worklet";
  return bezier(x, 0.6, 0, 0.9, 0.5);
};
export const easeLand = (x: number): number => {
  "worklet";
  return bezier(x, 0.4, 0, 1, 0.7);
};
const easeWave = (x: number): number => {
  "worklet";
  return bezier(x, 0.35, 0.2, 0.7, 0.8);
};

/** The danger at which the wall takes its next tone and the shell swells once. */
export const DANGER_STEPS = [0.33, 0.66, 0.85] as const;
export const dangerStep = (danger: number): number => DANGER_STEPS.filter((x) => danger >= x).length;
/** One frank step of tone each time, never a slide. */
export const WALLS = ["#7A2A22", "#8C3020", "#9E3A20", "#B0441F"] as const;

export const TIMES = {
  settle: 380,
  /** The next bomb rolls in and pushes what is left of the last one out. */
  roll: 430,
  leave: 150,
  light: 450,
  /** The dock changes hands as the two bombs cross; an explosion waits until the bomb is still. */
  cross: 190,
  rest: 380,
  pass: 640,
  fade: 150,
  hold: 100,
  burst: 180,
  slip: 690,
  boom: 890,
  sameTap: 700,
} as const;

/** What is burning, how it got there and since when. Clocks run from 0 to the end of their movement and stay there. */
export interface BombClock {
  /** Drunk mode and Reduce Motion: no shake, no roll, no pulse. */
  calm: boolean;
  /** Reduce Motion alone keeps short fades; drunk mode cuts. */
  reduce: boolean;
  width: number;
  cx: number;
  radius: number;
  k: number;
  low: boolean;
  /** 0 to 1, over the longest fuse there can be: never a hint at the real one. */
  danger: number;
  burning: boolean;
  /** Since the last tick, and which way it leaned. */
  tick: number;
  lean: number;
  /** Since the last danger step. */
  step: number;
  /** Running time, for the tremor. */
  now: number;
  /** Length of rope left in the air, for the lag of its tip. */
  arm: number;
}

export interface Pose {
  sx: number;
  sy: number;
  rot: number;
  dx: number;
  dy: number;
  tag: number;
  cord: number;
}

const still = (): Pose => {
  "worklet";
  return { sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, tag: 0, cord: 0 };
};

const damp = (u: number, late: number, period: number, fade: number): number => {
  "worklet";
  return u < late ? 0 : Math.sin(((u - late) / period) * 2 * Math.PI) * Math.exp(-(u - late) / fade);
};
const bump = (t: number, a: number, b: number): number => {
  "worklet";
  return Math.sin(Math.PI * seg(t, a, b));
};

/** Falls 10 px, one squash of 3.5 %, still. The tag swings once. */
export function settlePose(t: number): Pose {
  "worklet";
  const fall = seg(t, 0, 110);
  const d = seg(t, 110, 380);
  const squash = Math.sin(Math.PI * d) * (1 - d * 0.4);
  return { ...still(), sx: 1 + 0.03 * squash, sy: 1 - 0.035 * squash, dy: -10 * (1 - fall * fall), tag: 3.2 * Math.sin(d * Math.PI * 2) * (1 - d) };
}

export function lightPose(t: number): Pose {
  "worklet";
  const a = bump(t, 90, 210);
  const b = bump(t, 210, 360);
  return { ...still(), sx: 1 + 0.055 * a - 0.02 * b, sy: 1 - 0.075 * a + 0.03 * b, tag: -3 * a + 2 * b };
}

/** A tick squashes the shell by 3 % and leans it 1.5 to 3 degrees; the tag answers 60 ms later, the rope tip 30. */
export function burnPose(c: BombClock): Pose {
  "worklet";
  if (c.calm) return still();
  const t = c.danger;
  const u = c.tick;
  const fear = Math.max(0, (t - 0.5) * 2);
  const squash = bump(u, 0, 160);
  const swell = 1 + (c.low ? 0.035 : 0.06) * t * t * (3 - 2 * t) + 0.05 * bump(c.step, 0, 200);
  const s = c.now / 1000;
  return {
    sx: swell * (1 + 0.03 * squash),
    sy: swell * (1 - 0.03 * squash),
    rot: fear * 0.35 * Math.sin(s * 97 + 1) + (1.5 + 1.5 * t) * c.lean * (bump(u, 0, 130) - 0.28 * bump(u, 130, 260)),
    dx: fear * (1.5 * Math.sin(s * 83) + 0.9 * Math.sin(s * 131)),
    dy: 0,
    tag: -(4.7 + 4.7 * t) * c.lean * damp(u, 60, 360, 190),
    cord: -Math.min(4, (57.3 * 7) / Math.max(40, c.arm)) * c.lean * damp(u, 30, 300, 120),
  };
}

export interface Roll {
  x: number;
  rot: number;
  opacity: number;
  /** Tag and rope hang loose: they follow the roll 80 ms late. */
  lag: number;
}

const outAngle = (t: number): number => {
  "worklet";
  return -3 * Math.sin(seg(t, 0, 55) * Math.PI) + 82 * easeIn(seg(t, 40, 225));
};
const inAngle = (t: number): number => {
  "worklet";
  return -82 * (1 - easeOut(seg(t, 150, 350))) + 2.2 * Math.sin(seg(t, 290, 380) * Math.PI);
};

/** The bomb that leaves: leans back 50 ms, then rolls out to the right. */
export function rollOut(t: number, c: Pick<BombClock, "calm" | "width">): Roll {
  "worklet";
  if (c.calm) return { x: 0, rot: 0, opacity: t < TIMES.fade / 2 ? 1 : 0, lag: 0 };
  return {
    x: -5 * Math.sin(seg(t, 0, 55) * Math.PI) + (c.width + 70) * easeIn(seg(t, 40, 225)),
    rot: outAngle(t),
    opacity: t < 225 ? 1 : 0,
    lag: clamp(-0.55 * (outAngle(t) - outAngle(t - 80)), -34, 10),
  };
}

/** The bomb that comes: rolls in from the left, settles once. */
export function rollIn(t: number, c: Pick<BombClock, "calm" | "reduce" | "width">): Roll {
  "worklet";
  if (c.calm) return { x: 0, rot: 0, opacity: t < TIMES.fade / 2 ? 0 : c.reduce ? seg(t, TIMES.fade / 2, TIMES.fade) : 1, lag: 0 };
  return {
    x: -(c.width + 70) * (1 - easeOut(seg(t, 150, 350))) + 4 * Math.sin(seg(t, 290, 380) * Math.PI),
    rot: inAngle(t),
    opacity: t >= 150 ? 1 : 0,
    lag: t < 150 ? 0 : clamp(-0.5 * (inAngle(t) - inAngle(Math.max(150, t - 80))), -30, 10) + 9 * damp(t, 330, 300, 110),
  };
}

/** Left edge of the new ground during a pass: laid by the trailing edge of the bomb that leaves. */
export const floorEdge = (t: number, c: Pick<BombClock, "calm" | "width">): number => {
  "worklet";
  if (c.calm) return t < TIMES.fade / 2 ? 0 : c.width;
  return Math.min(c.width, (c.width + 70) * easeIn(seg(t, 40, 225)));
};

/** The next round's bomb rolls in from the left. */
export function nextRoll(t: number, c: Pick<BombClock, "calm" | "reduce" | "width" | "radius">): Roll {
  "worklet";
  if (c.calm) return { x: 0, rot: 0, opacity: 1, lag: 0 };
  const left = 1 - easeOut(seg(t, 0, 250));
  return { x: -(c.width / 2 + c.radius + 10) * left, rot: -82 * left, opacity: 1, lag: 0 };
}
export function nextPose(t: number): Pose {
  "worklet";
  const z = seg(t, 200, 430);
  return { ...still(), sx: 1 + 0.022 * Math.sin(z * Math.PI), sy: 1 - 0.026 * Math.sin(z * Math.PI), tag: 4 * Math.sin(z * Math.PI * 2) * (1 - z) };
}

/** Squash and turn are about the contact point: how far the mouth of the collar moves, for the rope and the tag. */
export function mouthShift(pose: Pose, k: number): { x: number; y: number } {
  "worklet";
  const px = MOUTH[0] * k;
  const py = (MOUTH[1] - R) * k;
  const a = (pose.rot * Math.PI) / 180;
  const x = px * pose.sx;
  const y = py * pose.sy;
  return { x: x * Math.cos(a) - y * Math.sin(a) - px + pose.dx, y: x * Math.sin(a) + y * Math.cos(a) - py + pose.dy };
}

/** How much of the rope has burnt, 0 to 1. In the explosion the spark runs the rest in 100 ms. */
export function burnt(danger: number, lit: boolean, boom: number): number {
  "worklet";
  if (!lit) return 0;
  const now = 0.004 + 0.955 * danger;
  if (boom < 0) return now;
  const j = seg(boom, 0, TIMES.hold);
  return lerp(now, 1, j * j);
}

/** The spark as it catches. */
export const sparkBirth = (t: number): number => {
  "worklet";
  if (t < 70) return 0;
  return t < 200 ? 1.2 * easeOut(seg(t, 70, 200)) : lerp(1.2, 1, seg(t, 200, 300));
};

/** The ground catches fire from the end of the rope: an amber front, the brick 65 ms behind. Share of the way done. */
export function fireWave(t: number): { amber: number; brick: number } {
  "worklet";
  return { amber: easeWave(seg(t, 100, 350)), brick: easeWave(seg(t, 165, 425)) };
}

// The explosion, 890 ms: 0 the spark jumps to the collar, 100 a held frame, 180 everything leaves. Out of the
// smoke come the bowl and the collar, the only things that stay. The tag comes back down as the slip.
export interface Flight {
  x: number;
  y: number;
  rot: number;
  scale: number;
}
/** Where each piece goes: x in widths, y in scene heights, turn, final size. All are off the screen at 450. */
export const PIECE_FLIGHTS: readonly Flight[] = [
  { x: 0.8, y: -0.8, rot: 170, scale: 1.1 },
  { x: 1.05, y: -0.2, rot: 130, scale: 1.2 },
  { x: 0.92, y: 0.62, rot: 125, scale: 1.8 },
  { x: -0.92, y: 0.6, rot: -115, scale: 1.8 },
  { x: -1.05, y: -0.42, rot: -165, scale: 1.1 },
  { x: -0.1, y: -1.15, rot: 200, scale: 0.8 },
];
export function pieceAt(t: number, f: Flight, width: number, height: number): Flight & { opacity: number } {
  "worklet";
  const u = seg(t, 180, 450);
  const w = 1 - Math.pow(1 - u, 1.35);
  return { x: f.x * width * w, y: f.y * height * w, rot: f.rot * w, scale: lerp(1.04, f.scale, Math.pow(u, 0.8)), opacity: t >= 180 && u < 1 ? 1 : 0 };
}
export function tornTagAt(t: number, width: number, height: number): Flight & { opacity: number } {
  "worklet";
  const v = seg(t, 180, 390);
  const x = 1 - Math.pow(1 - v, 1.15);
  return { x: -width * 1.35 * x, y: -height * 0.4 * x, rot: -1.6 - 200 * x, scale: 1, opacity: t >= 180 && v < 1 ? 1 : 0 };
}
export interface Shard {
  angle: number;
  speed: number;
  spin: number;
  life: number;
}
export function shardAt(t: number, s: Shard, radius: number, height: number): Flight & { opacity: number } {
  "worklet";
  const v = seg(t, 180, 180 + s.life);
  const reach = radius * 0.55 + s.speed * height * 0.62 * (1 - Math.pow(1 - v, 1.6));
  return { x: Math.cos(s.angle) * reach, y: Math.sin(s.angle) * reach + 120 * v * v, rot: s.spin * v, scale: 1, opacity: t >= 180 && v < 1 ? 1 : 0 };
}
export const burstScale = (t: number, layer: number): number => {
  "worklet";
  const start = 180 + (layer === 0 ? 0 : layer === 1 ? 22 : 48);
  const length = layer === 0 ? 190 : layer === 1 ? 198 : 212;
  const k = easeOut(seg(t, start, start + length));
  return k > 0 ? lerp(0.12, 1, k) : 0;
};
export function burstShake(t: number): { x: number; y: number } {
  "worklet";
  const left = 1 - seg(t, 180, 400);
  const a = t < 180 ? 0 : Math.sin(t / 11) * 7 * left * left;
  return { x: a, y: -a * 0.6 };
}
/** The bowl hops out of the smoke and lands at 560, with one squash and one rock. `dx`, `dy`: from its place to the centre of the bomb. */
export function bowlAt(t: number, dx: number, dy: number, height: number) {
  "worklet";
  const u = seg(t, 250, 560);
  const l = seg(t, 560, 870);
  const squash = bump(t, 560, 670);
  const grown = lerp(0.4, 1, easeOut(u));
  return {
    x: dx * (1 - u),
    y: dy * (1 - u) - height * 0.05 * 4 * u * (1 - u),
    rot: (1 - u) * -60 + 7 * Math.sin(l * Math.PI * 2) * (1 - l) - 4 * l,
    sx: grown * (1 + 0.05 * squash),
    sy: grown * (1 - 0.08 * squash),
    opacity: t >= 250 ? 1 : 0,
  };
}
/** The collar follows, spinning, and lands at 760 on the corner of the slip, in the hole it has burnt. */
export function neckAt(t: number, dx: number, dy: number, height: number) {
  "worklet";
  const n = seg(t, 300, 760);
  const m = seg(t, 760, 890);
  return {
    x: dx * (1 - n),
    y: dy * (1 - n) - height * 0.2 * 4 * n * (1 - n) - 7 * Math.sin(Math.PI * seg(m, 0, 0.45)),
    rot: -420 * (1 - n) + 9 * Math.sin(m * Math.PI * 2) * (1 - m),
    scale: lerp(0.5, 1, easeOut(n)),
    opacity: n > 0 ? 1 : 0,
  };
}
export const shoutScale = (t: number): number => {
  "worklet";
  const s = seg(t, 290, 500);
  return s < 0.55 ? lerp(1.45, 0.94, easeLand(s / 0.55)) : lerp(0.94, 1, easeOut((s - 0.55) / 0.45));
};
export const nameDrop = (t: number): { y: number; opacity: number } => {
  "worklet";
  const n = seg(t, 400, 560);
  return { y: -16 * (1 - easeOut(n)), opacity: clamp(n * 5) };
};
export const slipLanding = (t: number): { y: number; rot: number; scale: number; opacity: number } => {
  "worklet";
  const k = easeLand(seg(t, 560, 690));
  return { y: -64 * (1 - k), rot: 2.5 * (1 - k), scale: lerp(1.06, 1, k), opacity: t >= 560 ? 1 : 0 };
};

/** Right edge of the bomb that rolls in: what is left of the last round rides on it. */
export const leaveEdge = (t: number, c: Pick<BombClock, "width" | "radius" | "cx">): number => {
  "worklet";
  return c.cx - (c.width / 2 + c.radius + 10) * (1 - easeOut(seg(t, 0, 250))) + c.radius;
};

/** Six reused bits, each a ballistic hop of 420 to 560 ms from the spark. */
const BIT_TABLE: readonly number[] = Array.from({ length: 96 }, (_, i) => {
  const x = Math.sin((i + 1) * 127.1) * 43758.5453;
  return x - Math.floor(x);
});
export function bitAt(ms: number, i: number): { x: number; y: number; rot: number; scale: number; opacity: number } {
  "worklet";
  const life = 420 + i * 28;
  const clock = ms + i * 97;
  const cycle = Math.floor(clock / life);
  const u = (clock % life) / life;
  const a = -Math.PI * ((BIT_TABLE[(cycle * 7 + i * 2) % 96] ?? 0.5) * 1.5 - 0.25);
  const v = 44 + 46 * (BIT_TABLE[(cycle * 5 + i * 3 + 1) % 96] ?? 0.5);
  return {
    x: Math.cos(a) * v * u * 1.1 + Math.cos(a) * 12,
    y: Math.sin(a) * v * u + 62 * u * u + Math.sin(a) * 12,
    rot: Math.atan2(Math.sin(a) * v + 124 * u, Math.cos(a) * v) * 57.3,
    scale: 1.25 - u * 0.6,
    opacity: u < 0.55 ? 1 : 0,
  };
}
