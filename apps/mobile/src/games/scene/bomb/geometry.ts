import { CAP, fitSize } from "../metrics";
import { clamp, f1, lerp, polyline, rad, seeded, smooth, type Point } from "../shapes";

// The bomb is drawn in its own space: centre 0,0, radius R, in a box of 500 by 500. Everything here is
// pure, so the shell, its cracks, its pieces and the wreck are all cut from the same numbers.
export const R = 172;
export const BOX = 500;

/**
 * Fuse collar: two drums on an axis 26 degrees right of vertical. [half width, half depth, height].
 */
export const COLLAR = {
  angle: 26,
  x: 0.4075 * R,
  y: -0.836 * R,
  drums: [
    [0.33 * R, 0.085 * R, 0.1 * R],
    [0.225 * R, 0.06 * R, 0.15 * R],
  ] as const,
  hole: [0.13 * R, 0.035 * R] as const,
};
export const AXIS: Point = [Math.sin(rad(COLLAR.angle)), -Math.cos(rad(COLLAR.angle))];
/** Where the rope comes out. */
export const MOUTH: Point = [COLLAR.x + AXIS[0] * 0.25 * R, COLLAR.y + AXIS[1] * 0.25 * R];
/** The box the collar alone needs, to keep its three states small in memory. */
export const COLLAR_BOX = { x: 0, y: -232, w: 156, h: 132 } as const;

export interface CollarPart {
  body: string;
  light: string;
  dark: string;
  top: { y: number; rx: number; ry: number };
  /** The shadow the upper drum throws on the lower one. */
  seat: { y: number; rx: number; ry: number } | null;
}

/** Bottom drum first. Drawn in a group moved to COLLAR.x, COLLAR.y and turned by COLLAR.angle. */
export const COLLAR_PARTS: readonly CollarPart[] = (() => {
  let y = 0;
  return COLLAR.drums.map(([rx, ry, h], i) => {
    const edge = (x: number) => ry * Math.sqrt(1 - (x / rx) ** 2);
    const [x1, x2] = [-rx * 0.52, rx * 0.42];
    const part: CollarPart = {
      body: `M${f1(-rx)} ${f1(y - h)}V${f1(y)}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(rx)} ${f1(y)}V${f1(y - h)}Z`,
      light: `M${f1(-rx)} ${f1(y - h)}V${f1(y)}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(x1)} ${f1(y + edge(x1))}V${f1(y - h)}Z`,
      dark: `M${f1(x2)} ${f1(y - h)}V${f1(y + edge(x2))}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(rx)} ${f1(y)}V${f1(y - h)}Z`,
      top: { y: y - h, rx, ry },
      seat: i === 0 ? { y: y - h, rx: COLLAR.drums[1][0] + 4, ry: COLLAR.drums[1][1] + 3 } : null,
    };
    y -= h;
    return part;
  });
})();
export const COLLAR_TOP = -(COLLAR.drums[0][2] + COLLAR.drums[1][2]);

export interface Band {
  fontSize: number;
  area: string;
  lines: string;
  /** The arc the name stands on. */
  baseline: string;
}

/** The belt with the name, seen from slightly above. Its height follows the size of the type. */
export function band(name: string): Band {
  let size = fitSize(name, "numeral", 132, 278);
  if (size < 90) size = fitSize(name, "numeral", 90, 312);
  const cap = CAP.numeral * size;
  const h = Math.max(cap + 52, 104);
  const middle = 0.255 * R;
  const K = 0.26;
  const side = (from: number) => {
    let y = from;
    for (let i = 0; i < 8; i++) y = from - K * Math.sqrt(R * R - y * y);
    return y;
  };
  const top = side(middle - h / 2);
  const bottom = side(middle + h / 2);
  const rt = Math.sqrt(R * R - top * top);
  const rb = Math.sqrt(R * R - bottom * bottom);
  const tx = 0.97 * R;
  const ty = middle + cap / 2 - K * tx;
  return {
    fontSize: size,
    area: `M${-R - 9} ${f1(top)}H${f1(-rt)}A${f1(rt)} ${f1(K * rt)} 0 0 0 ${f1(rt)} ${f1(top)}H${R + 9}V${f1(bottom)}H${f1(rb)}A${f1(rb)} ${f1(K * rb)} 0 0 1 ${f1(-rb)} ${f1(bottom)}H${-R - 9}Z`,
    lines: `M${f1(-rt)} ${f1(top)}A${f1(rt)} ${f1(K * rt)} 0 0 0 ${f1(rt)} ${f1(top)}M${f1(-rb)} ${f1(bottom)}A${f1(rb)} ${f1(K * rb)} 0 0 0 ${f1(rb)} ${f1(bottom)}`,
    baseline: `M${f1(-tx)} ${f1(ty)}A${f1(tx)} ${f1(K * tx)} 0 0 0 ${f1(tx)} ${f1(ty)}`,
  };
}

/** The shaded crescent, right and bottom: a ring with its hole moved to the light. */
export const CRESCENT = `M${-R - 3} 0a${R + 3} ${R + 3} 0 1 0 ${2 * R + 6} 0a${R + 3} ${R + 3} 0 1 0 ${-2 * R - 6} 0ZM${f1(-1.1 * R)} ${f1(-0.15 * R)}a${f1(0.97 * R)} ${f1(0.97 * R)} 0 1 0 ${f1(1.94 * R)} 0a${f1(0.97 * R)} ${f1(0.97 * R)} 0 1 0 ${f1(-1.94 * R)} 0Z`;

/** Window light, top left: two slabs between two circles. */
export const GLINT = (() => {
  const p = (a: number, r: number) => `${f1(Math.cos(rad(a)) * r)} ${f1(Math.sin(rad(a)) * r)}`;
  const slab = (a: number, b: number, r1: number, r2: number) => `M${p(a, r1)}A${r1} ${r1} 0 0 1 ${p(b, r1)}L${p(b - 1, r2)}A${r2} ${r2} 0 0 0 ${p(a + 2, r2)}Z`;
  return slab(209, 238, 0.89 * R, 0.74 * R) + slab(243, 250, 0.89 * R, 0.76 * R);
})();

/** A smooth blob of radius 100 with `n` lobes of depth `k`: the heat around the collar. Scaled, never redrawn. */
function lobes(n: number, k: number, phase: number): string {
  const points: Point[] = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 2 * Math.PI;
    const reach = 100 * (1 - k + k * Math.cos(n * a + phase) * (1 + 0.35 * Math.cos(2 * a + phase * 2)));
    points.push([Math.cos(a) * reach, Math.sin(a) * reach]);
  }
  return smooth(points, true);
}
export const HEAT_SHAPES = [lobes(5, 0.07, 0.6), lobes(6, 0.08, 2.1), lobes(5, 0.1, 4)] as const;

/** Radius of the three heat shapes, in R, for a danger of 0 to 1. */
export function heatScale(danger: number, shape: 0 | 1 | 2): number {
  "worklet";
  if (shape === 0) return danger <= 0 ? 0 : 0.3 + 1.95 * Math.pow(danger, 0.85);
  if (shape === 1) return danger < 0.1 ? 0 : 0.12 + 1.72 * (danger - 0.1);
  return danger < 0.3 ? 0 : 0.1 + 1.75 * (danger - 0.3);
}

export interface Fracture {
  /** Five cracks from the rim to the inside. */
  spokes: readonly (readonly Point[])[];
  /** The five sides of the piece in the middle. */
  sides: readonly (readonly Point[])[];
  /** Six polygons: five around, the middle one last. */
  pieces: readonly (readonly Point[])[];
  /** Order in which the cracks grow, one entry per segment. */
  growth: readonly number[];
}

function fracture(rim: readonly number[], inner: readonly Point[], seed: number, order: readonly number[]): Fracture {
  const random = seeded(seed);
  const zigzag = (p: Point, q: Point, n: number, amount: number): Point[] => {
    const out: Point[] = [p];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = -(q[1] - p[1]) / length;
    const ny = (q[0] - p[0]) / length;
    for (let i = 1; i < n; i++) {
      const k = (i + (random() - 0.5) * 0.4) / n;
      const s = (i % 2 ? 1 : -1) * amount * R * (0.6 + 0.6 * random());
      out.push([lerp(p[0], q[0], k) + nx * s, lerp(p[1], q[1], k) + ny * s]);
    }
    out.push(q);
    return out;
  };
  const onRim = rim.map((a): Point => [Math.cos(rad(a)) * R, Math.sin(rad(a)) * R]);
  const inside = inner.map(([a, k]): Point => [Math.cos(rad(a)) * k * R, 0.2 * R + Math.sin(rad(a)) * k * R]);
  const spokes = onRim.map((p, i) => zigzag(p, inside[i]!, i < 2 ? 4 : 3, 0.055));
  const sides = inside.map((p, i) => zigzag(p, inside[(i + 1) % 5]!, 3, 0.045));
  const arc = (a: number, b: number): Point[] => {
    const n = Math.ceil((b - a) / 4);
    return Array.from({ length: n - 1 }, (_, i): Point => {
      const t = rad(a + ((b - a) * (i + 1)) / n);
      return [Math.cos(t) * R, Math.sin(t) * R];
    });
  };
  const pieces: Point[][] = rim.map((a, i) => {
    const j = (i + 1) % 5;
    return [...spokes[i]!.slice().reverse(), ...arc(a, j ? rim[j]! : rim[0]! + 360), ...spokes[j]!, ...sides[i]!.slice().reverse().slice(1, -1)];
  });
  pieces.push(sides.flatMap((side) => side.slice(0, -1)));
  const growth = order.filter((spoke, i) => order.slice(0, i + 1).filter((z) => z === spoke).length < spokes[spoke]!.length);
  return { spokes, sides, pieces, growth };
}

/** Four ways to break, one per round. The first two rim points stay on each side of the collar. */
export const FRACTURES: readonly Fracture[] = [
  fracture([-92, -34, 50, 126, 209], [[-106, 0.47], [-34, 0.4], [48, 0.49], [126, 0.42], [204, 0.34]], 11, [0, 1, 0, 0, 1, 4, 0, 1, 4, 2, 1, 4, 3, 2, 3, 2]),
  fracture([-98, -22, 36, 112, 186], [[-88, 0.4], [-18, 0.46], [52, 0.4], [118, 0.5], [192, 0.42]], 23, [4, 1, 4, 0, 1, 4, 0, 3, 1, 0, 2, 3, 1, 2, 0, 2]),
  fracture([-88, -40, 28, 140, 222], [[-118, 0.38], [-46, 0.48], [30, 0.44], [138, 0.46], [216, 0.44]], 37, [1, 1, 4, 1, 2, 0, 4, 1, 2, 0, 4, 0, 3, 2, 0, 3]),
  fracture([-104, -30, 62, 104, 198], [[-98, 0.5], [-30, 0.36], [44, 0.46], [112, 0.36], [190, 0.48]], 58, [0, 4, 0, 1, 4, 0, 3, 1, 0, 4, 3, 1, 2, 1, 2, 3]),
];
export const fractureOf = (round: number): Fracture => FRACTURES[Math.max(0, round - 1) % FRACTURES.length]!;

/** The first `m` segments of a crack as a splinter: `width` wide at the rim, sharp at the tip. */
export function splinter(line: readonly Point[], m: number, width: number): string {
  if (m < 1) return "";
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i <= m; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const h = (width * (1 - i / m) * (i % 2 ? 1 : 0.72)) / 2;
    const nx = -(b[1] - a[1]) / length;
    const ny = (b[0] - a[0]) / length;
    const p = line[i]!;
    left.push([p[0] + nx * h, p[1] + ny * h]);
    right.unshift([p[0] - nx * h, p[1] - ny * h]);
  }
  return polyline([...left, ...right], true);
}

/** How many segments of the cracks are open: none before .58 of the danger, all at .99. */
export const crackStep = (danger: number, cut: Fracture): number => (danger <= 0.58 ? -1 : Math.floor(clamp((danger - 0.58) / 0.41) * cut.growth.length));

/** The open cracks at a step: the dark opening (`width` 1) or the fire inside it (.5). */
export function cracks(cut: Fracture, step: number, width: number): string {
  const open = new Map<number, number>();
  for (const spoke of cut.growth.slice(0, step + 1)) open.set(spoke, (open.get(spoke) ?? 0) + 1);
  return [...open].map(([spoke, m]) => splinter(cut.spokes[spoke]!, m, (9 + m * 4.6) * width)).join("");
}

// The wreck: what is left of the shell. A tall horn on the left that still follows the round of the bomb,
// a deep notch, a low ragged right side. FRONT is the broken line towards us, BACK the inside of the far wall.
export const FRONT: readonly Point[] = [[-126, -117], [-100, -70], [-112, -36], [-70, -14], [-58, 30], [-20, 22], [6, 70], [24, 102], [44, 52], [80, 62], [98, 14], [136, 16], [164, -52]];
export const BACK: readonly Point[] = [[-126, -117], [-96, -98], [-74, -112], [-52, -58], [-22, -74], [2, -34], [38, -52], [62, -14], [100, -34], [130, -22], [164, -52]];
const joined = (points: readonly Point[]) => polyline(points).slice(1);
export const BOWL = {
  body: `M${joined(FRONT)}A${R} ${R} 0 1 1 -126 -117Z`,
  inside: `M${joined(BACK)}L${joined([...FRONT].reverse())}Z`,
  edge: polyline(FRONT),
  back: polyline(BACK),
  /** Thickness of the broken edge. */
  rim: FRONT.slice(1)
    .map((q, i) => polyline([FRONT[i]!, q, [q[0] + 5, q[1] - 10], [FRONT[i]![0] + 5, FRONT[i]![1] - 10]], true))
    .join(""),
  cracks: [
    splinter([[-58, 30], [-48, 62], [-66, 84], [-52, 116]], 3, 24),
    splinter([[98, 14], [108, 46], [94, 66], [104, 92]], 3, 20),
  ],
} as const;

/** One flame in three flat tones; its foot is hidden by the front wall. */
export const FLAME = [
  "M-58 60C-84 8 -52 -22 -46 -62C-30 -48 -26 -34 -24 -20C-14 -52 -8 -88 12 -118C16 -84 36 -62 40 -34C46 -44 50 -52 51 -64C72 -32 78 14 56 60Z",
  "M-40 60C-56 20 -36 -2 -32 -22C-22 -12 -18 -4 -14 8C-8 -24 0 -44 9 -66C14 -40 28 -18 30 4C36 0 38 -8 40 -16C54 6 54 34 40 60Z",
  "M-20 60C-28 38 -14 26 -8 10C-2 20 0 24 4 28C8 16 10 6 12 -6C24 16 32 38 20 60Z",
] as const;

/** The collar in the wreck is tipped the other way: rotate(-10) scale(1 .94) skewX(-10) about its foot. */
export const BENT_MOUTH: Point = (() => {
  const a = rad(-10);
  const skew = Math.tan(rad(-10));
  const [x, y] = [MOUTH[0] - COLLAR.x, MOUTH[1] - COLLAR.y];
  const u = x + skew * y;
  const v = y * 0.94;
  return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
})();
/** The same transform as one matrix, for react-native-svg. */
export const BENT_MATRIX: readonly [number, number, number, number, number, number] = (() => {
  const a = rad(-10);
  const skew = Math.tan(rad(-10));
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [ma, mb, mc, md] = [c, s, c * skew - s * 0.94, s * skew + c * 0.94];
  return [ma, mb, mc, md, -(ma * COLLAR.x + mc * COLLAR.y), -(mb * COLLAR.x + md * COLLAR.y)];
})();

/** The burnt end of the rope, hanging out of the bent collar. */
export const STUB = {
  rope: smooth([[0, 2], [4, -17], [20, -31], [40, -25], [50, -5], [49, 20]]),
  strands: ([[1, -10, -10], [8, -24, 30], [21, -31, 75], [35, -28, 110], [46, -15, 150], [50, 2, 170]] as const)
    .map(([x, y, a]) => {
      const c = Math.cos(rad(a - 50)) * 6;
      const s = Math.sin(rad(a - 50)) * 6;
      return `M${f1(x - c)} ${f1(y - s)}L${f1(x + c)} ${f1(y + s)}`;
    })
    .join(""),
  char: "M50 4L49 21",
  frays: "M46 22L39 34M49 24L49 38M52 22L59 33",
  embers: "M45 15L46 6M53 13L53 3",
} as const;
