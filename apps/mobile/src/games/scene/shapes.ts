/** Pure drawing helpers shared by the game scenes: numbers in, SVG path strings out. */

export type Point = readonly [number, number];

export const clamp = (value: number, low = 0, high = 1): number => {
  "worklet";
  return Math.max(low, Math.min(high, value));
};
export const lerp = (a: number, b: number, k: number): number => {
  "worklet";
  return a + (b - a) * k;
};
/** Where `t` stands between `a` and `b`, 0 to 1. */
export const seg = (t: number, a: number, b: number): number => {
  "worklet";
  return Math.max(0, Math.min(1, (t - a) / (b - a)));
};

export const rad = (degrees: number): number => (degrees * Math.PI) / 180;
/** One decimal is enough for a path, and keeps it short. */
export const f1 = (n: number): string => n.toFixed(1);

/** The same "random" numbers at each call: a drawing must not change between two renders. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

export const polyline = (points: readonly Point[], closed = false): string => `M${points.map((p) => `${f1(p[0])} ${f1(p[1])}`).join("L")}${closed ? "Z" : ""}`;

/** Catmull-Rom through the points, as cubic curves. */
export function smooth(points: readonly Point[], closed = false): string {
  const n = points.length;
  const at = (i: number): Point => (closed ? points[(i + n) % n]! : points[clamp(i, 0, n - 1)]!);
  let d = `M${f1(at(0)[0])} ${f1(at(0)[1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return d + (closed ? "Z" : "");
}

export interface StarSpec {
  cx: number;
  cy: number;
  spikes: number;
  inner: number;
  outer: number;
  /** 0 regular, .4 ragged. */
  jitter: number;
  seed: number;
  stretchX?: number;
  stretchY?: number;
}

/** A burst with curved flanks. */
export function star({ cx, cy, spikes, inner, outer, jitter, seed, stretchX = 1, stretchY = 1 }: StarSpec): string {
  const random = seeded(seed);
  const points: Point[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const angle = ((i + (random() - 0.5) * 0.5) / spikes) * Math.PI - Math.PI / 2;
    const reach = (i % 2 ? inner : outer) * (1 + (random() - 0.5) * jitter);
    points.push([cx + Math.cos(angle) * reach * stretchX, cy + Math.sin(angle) * reach * stretchY]);
  }
  let d = `M${f1(points[0]![0])} ${f1(points[0]![1])}`;
  points.forEach((u, i) => {
    const w = points[(i + 1) % points.length]!;
    const near = i % 2 ? u : w;
    const bend = (axis: 0 | 1, centre: number) => lerp((u[axis] + w[axis]) / 2, lerp(centre, near[axis], 0.96), 0.32);
    d += `Q${f1(bend(0, cx))} ${f1(bend(1, cy))} ${f1(w[0])} ${f1(w[1])}`;
  });
  return `${d}Z`;
}

/** Everything a polygon covers as it slides along `by`: its thickness, seen from the side. */
export function sweep(polygon: readonly Point[], by: Point): string {
  const moved = polygon.map((p): Point => [p[0] + by[0], p[1] + by[1]]);
  const sides = polygon.map((a, i) => {
    const j = (i + 1) % polygon.length;
    const b = polygon[j]!;
    const quad: Point[] = [a, b, moved[j]!, moved[i]!];
    // All turning the same way, or the overlaps would cancel out.
    return polyline((b[0] - a[0]) * by[1] - (b[1] - a[1]) * by[0] < 0 ? quad.reverse() : quad, true);
  });
  return sides.join("") + polyline(moved, true);
}

/** A cardboard tag: square on the left, both right corners cut. */
export const tagShape = (w: number, h: number, cut = 26): string => `M6 0H${f1(w - cut)}L${f1(w)} ${cut}V${f1(h - cut)}L${f1(w - cut)} ${f1(h)}H6L0 ${f1(h - 6)}V6Z`;

export interface TagBack {
  outline: string;
  /** The burnt corner, stroked three times. */
  burn: string;
  burnScale: number;
  thread: string;
  eyelet: { x: number; y: number; r: number };
}

/**
 * The back of the tag, which is the penalty slip: eyelet on the left with what is left of its thread,
 * top right corner burnt. `eyeletY` moves the eyelet onto a line between two rows, smaller.
 */
export function tagBack(w: number, h: number, eyeletY?: number): TagBack {
  const cut = 24;
  const z = eyeletY ? 0.42 : 1;
  const [x, y, r] = eyeletY ? [18, eyeletY, 9] : [26, h * 0.5, 11];
  const corner: Point[] = [[62, 0], [55, 9], [46, 6], [41, 18], [29, 16], [26, 29], [13, 27], [10, 41], [0, 47]];
  const edge = corner.map((p) => `${f1(w - p[0] * z)} ${f1(p[1] * z)}`).join("L");
  return {
    outline: `M${cut} 0H${f1(w - 62 * z)}L${edge}V${f1(h - 6)}L${f1(w - 6)} ${f1(h)}H${cut}L0 ${f1(h - cut)}V${cut}Z`,
    burn: `M${edge}`,
    burnScale: z,
    thread: `M${x} ${f1(y)}C${x - 14} ${f1(y - 16)} ${x - 2} ${f1(y - 34)} ${x - 20} ${f1(y - 46)}`,
    eyelet: { x, y, r },
  };
}
