// Curves of the game scenes (MOTION.md). They run on the UI thread, inside the movements.

export function bezier(x: number, a: number, b: number, c: number, d: number): number {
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

export const CURVES = {
  linear: [0, 0, 1, 1],
  out: [0.2, 0.8, 0.2, 1],
  in: [0.5, 0, 0.9, 0.5],
  inOut: [0.42, 0, 0.58, 1],
  /** Turning over, changing size: slow at both ends. */
  flip: [0.45, 0.05, 0.2, 1],
  lift: [0.4, 0, 0.25, 1],
  /** One overshoot of about 7 percent. */
  slam: [0.3, 1.5, 0.5, 1],
  /** Leaves its place quickly, then runs out of speed. */
  burst: [0.2, 0.6, 0.4, 1],
  fall: [0.5, 0, 0.8, 0.6],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Curve = keyof typeof CURVES;
