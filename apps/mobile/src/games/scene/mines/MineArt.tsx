import { memo, type ReactElement } from "react";
import { closed, polar } from "../arcs";
import { DANGER, paint, personTones } from "../colours";
import { all, B, C, G, OUT, P, picture, pictureAt, Shout, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, seeded, star, type Point } from "../shapes";
import { horn, sheen, smallMine, STEEL, tumbler, wreck } from "../things";
import type { MinesLayout } from "./layout";

const { ink, cream, creamShade, amber, coral } = paint;
const EARTH = ["#DB9D66", "#CB8A53"] as const;
const EARTH_LIT = "#F0C293";
const EARTH_EDGE = "#7C4526";
const SOIL = "#5A3220";
const SOIL_DARK = "#42241A";
const WOOD = "#A7663A";
const SAFE = "#1F6B43";

const TUFTS = [3, 11, 17, 20, 24];
const STONES = [5, 14, 23];

/** The earth the blocks lie in, down to the dock, with its front in the shade. */
export const Soil = memo(function Soil({ layout, width, base, shadow }: { layout: MinesLayout; width: number; base: number; shadow: string }) {
  const { field: f, cut } = layout;
  const right = f.x + f.width;
  const beside = cut.x > right;
  const top = cut.y + (beside ? 0 : 14);
  const x = cut.x + 2;
  const wave = `M${f1(x)} ${f1(top + 2)}C${f1(x + cut.width * 0.2)} ${f1(top - 6)} ${f1(x + cut.width * 0.34)} ${f1(top + 10)} ${f1(x + cut.width * 0.55)} ${f1(top + 1)}S${f1(x + cut.width * 0.87)} ${f1(top - 4)} ${f1(x + cut.width - 4)} ${f1(top + 4)}V${f1(base + 6)}H${f1(x)}Z`;
  return picture(
    width,
    base + 6,
    null,
    B(f.x + 9, f.y + 6, f.width, base, 0, shadow),
    P(`M${f1(f.x + 2)} ${f1(f.y - 4)}H${f1(right - 2)}V${f1(base + 6)}H${f1(f.x + 2)}Z`, SOIL, ink),
    P(wave, SOIL_DARK, beside ? ink : undefined),
  );
});

/** One block of earth with its front edge. Its number picks the tone and the only mark on it. */
export const Block = memo(function Block({ width: w, height: h, edge: e, index: i }: { width: number; height: number; edge: number; index: number }) {
  const r = seeded(i + 3);
  const s = 1.8;
  const y = h - e - s;
  const q: Point[] = [[s + 5, s + 2 + r() * 1.6], [w * 0.36, s + r() * 1.4], [w * 0.68, s + 1.4 * r()], [w - s - 5, s + 1.6 + r() * 1.4], [w - s, s + 7], [w - s - r() * 1.4, h * 0.5], [w - s, h - s - 7], [w - s - 6, h - s], [w * 0.5, h - s - r() * 0.8], [s + 6, h - s], [s, h - s - 7], [s + r() * 1.4, h * 0.45], [s, s + 8]];
  const face: Point[] = [...q.slice(0, 6), [w - s - 0.6, y - 3], [w - s - 6, y + 1], [w * 0.62, y + r() * 2.4], [w * 0.3, y - 1 + r() * 2.4], [s + 6, y + 1], [s + 0.6, y - 3], ...q.slice(11)];
  const lit = [q[12]!, q[0]!, q[1]!, q[2]!, q[3]!].map(([x, v], n) => `${f1(x + (n ? 0 : 2.6))} ${f1(v + 3.4)}`).join("L");
  const k = Math.min(w, h) / 62;
  return picture(
    w,
    h,
    null,
    P(closed(q), EARTH_EDGE),
    P(closed(face), EARTH[(i + Math.floor(i / 5)) % 2]!),
    P(`M${lit}`, null, EARTH_LIT, 4.4),
    TUFTS.includes(i)
      ? G(
          `translate(${f1(w * (0.44 + 0.16 * r()))} ${f1(h * 0.62)}) scale(${k.toFixed(2)})`,
          P("M-13 5C-15 -4 -18 -8 -22 -11C-14 -11 -10 -8 -8 -5C-8 -14 -6 -20 -1 -26C1 -18 2 -12 2 -7C5 -12 10 -16 17 -17C13 -11 11 -4 10 5Z", "#5C9A43", ink, 2.6),
          P("M2 -7C5 -12 10 -16 17 -17C13 -11 11 -4 10 5H1Z", "#3F7430"),
        )
      : null,
    STONES.includes(i) ? G(`translate(${f1(w * 0.55)} ${f1(h * 0.46)}) scale(${k.toFixed(2)})`, P("M-14 7L-11 -6L2 -11L14 -4L15 7Z", "#B9A48C", ink, 2.6), P("M2 -9.5L13 -3.6L13.6 5.7H4Z", "#8D7A66")) : null,
    P(closed(q), null, ink, OUT - 0.3),
  );
});

export const Crack = memo(function Crack({ width: w, height: h }: { width: number; height: number }) {
  return picture(w, h, null, P(`M${f1(w * 0.5)} 5l-7 ${f1(h * 0.2)}l12 ${f1(h * 0.13)}l-9 ${f1(h * 0.2)}l8 ${f1(h * 0.22)}M${f1(w * 0.43)} ${f1(h * 0.22)}l${f1(-w * 0.24)} ${f1(h * 0.12)}M${f1(w * 0.52)} ${f1(h * 0.36)}l${f1(w * 0.27)} ${f1(h * 0.06)}l${f1(w * 0.1)} ${f1(h * 0.14)}`, null, ink, 3.4));
});

/** What was under a block: a number, a tick, the mine that went off, or one that nobody touched. */
export type Found = number | "tick" | "hit" | "left";

export const Well = memo(function Well({ width: w, height: h, found }: { width: number; height: number; found: Found }) {
  const s = 1.8;
  const hole = B(s, s + 2, w - 2 * s, h - 2 * s - 2, 8, SOIL_DARK, ink, OUT - 0.3);
  if (found === "hit" || found === "left") return picture(w, h, null, hole, B(s + 1.5, s + 9, w - 2 * s - 3, h - 2 * s - 12, 6, found === "hit" ? DANGER.wall : amber), G(`translate(${f1(w / 2)} ${f1(h / 2 + 3)})`, smallMine(Math.min(w, h) * 0.21)));
  const size = Math.min(h * 0.72, w * 0.72, 90);
  const k = Math.min(w, h);
  return picture(
    w,
    h,
    null,
    hole,
    B(s + 1.5, s + 10, w - 2 * s - 3, h - 2 * s - 13.5, 6, cream),
    B(s + 1.5, h - s - 10, w - 2 * s - 3, 6.5, 3, creamShade),
    typeof found === "number" ? T(w / 2, h / 2 + 3 + size * 0.35, String(found), "numeral", size, ink, "middle") : P(`M${f1(w / 2 - k * 0.19)} ${f1(h * 0.54)}l${f1(k * 0.13)} ${f1(k * 0.13)}l${f1(k * 0.25)} ${f1(-k * 0.27)}`, null, SAFE, k * 0.11),
  );
});

interface SignProps {
  id: string;
  name: string;
  width: number;
  height: number;
  /** On the right: mines still there, or sips still to give. */
  figure: { text: string; of: "mines" | "sips" } | null;
  /** After the blast: a corner is gone, the board is split, one post is short. */
  broken?: boolean;
}

/** Whose turn it is: a board in their colour on two posts, 30 px taller than `height`. */
export const Sign = memo(function Sign({ id, name, width: w, height: h, figure, broken = false }: SignProps) {
  const tones = personTones(id);
  const s = 3;
  const posts = 30;
  const X = w - 62;
  const size = h * 0.62;
  const icon = h * 0.2;
  const sips = figure?.of === "sips";
  const right = figure ? textWidth(figure.text, "numeral", size) + icon * (sips ? 2.4 : 3.6) + 10 : 0;
  const z = fitSize(name, "numeral", Math.min(h * (h > 60 ? 0.86 : 0.7), broken ? 84 * (h / 78) : 78 * Math.max(1, h / 84)), broken ? w - 100 : w - 34 - right - (figure ? 26 : 16));
  const middle = (h - 9) / 2;
  return picture(
    w,
    h + posts,
    null,
    B(26, h - 8, 20, broken ? 20 : posts + 6, 2, WOOD, ink),
    broken ? P(`M${f1(w - 50)} ${f1(h - 8)}h20v26l-7 -7l-6 9l-7 -8Z`, WOOD, ink) : B(w - 46, h - 8, 20, posts + 6, 2, WOOD, ink),
    broken
      ? P(`M${s + 4} ${s + 3}L${f1(X - 9)} ${s + 1}L${f1(X - 3)} ${s + 15}L${f1(X + 5)} ${s + 1}L${f1(w - 30)} ${s}L${f1(w - 23)} ${s + 13}L${f1(w - 11)} ${s + 15}L${f1(w - s)} ${s + 30}L${f1(w - s)} ${f1(h - s - 4)}L${s} ${f1(h - s)}Z`, tones.band, ink)
      : P(`M${s + 4} ${s + 3}L${f1(w - s - 3)} ${s}L${f1(w - s)} ${f1(h - s - 4)}L${s} ${f1(h - s)}Z`, tones.band, ink),
    P(`M${s + 1.7} ${f1(h - s - 12)}L${f1(w - s - 1.8)} ${f1(h - s - 15)}V${f1(h - s - 6)}L${s + 1.8} ${f1(h - s - 1.8)}Z`, tones.edge),
    h > 60 ? C(15, 15, 3.6, ink) : null,
    h > 60 && !broken ? C(w - 15, 13, 3.6, ink) : null,
    T(broken ? (w - 62) / 2 + 4 : 26, middle + z * 0.36, name, "numeral", z, ink, broken ? "middle" : "start"),
    figure ? T(w - 22 - icon * (sips ? 2.4 : 3.4), middle + size * 0.36, figure.text, "numeral", size, ink, "end") : null,
    figure ? G(`translate(${f1(w - 20 - icon * (sips ? 1 : 1.45))} ${f1(middle + 1)})`, sips ? tumbler(icon * 2) : smallMine(icon)) : null,
    broken ? P(`M${f1(X - 3)} ${s + 15}L${f1(X + 7)} ${f1(h * 0.34)}L${f1(X - 5)} ${f1(h * 0.52)}L${f1(X + 6)} ${f1(h * 0.7)}L${f1(X - 2)} ${f1(h - s - 2)}M${f1(X + 7)} ${f1(h * 0.34)}L${f1(X + 22)} ${f1(h * 0.42)}`, null, ink, 3.6) : null,
  );
});

// --- the blast. Everything is drawn around its middle, at the size where the mine is 82 px of radius.

const around = (r: number): readonly [number, number, number, number] => [-r, -r, 2 * r, 2 * r];
const burst = (spikes: number, inner: number, outer: number, seed: number) => star({ cx: 0, cy: 0, spikes, inner, outer, jitter: 0.16, seed });

const lump = (size: number, seed: number): Point[] => {
  const r = seeded(seed);
  return Array.from({ length: 6 }, (_, n) => polar(n * 60 + r() * 26, size * (0.8 + r() * 0.3)));
};
const inLight = (p: readonly Point[]): Point[] => [p[4]!, p[5]!, p[0]!, [p[1]![0] * 0.25, p[1]![1] * 0.25]];
const rock = (x: number, y: number, size: number, seed: number): ReactElement => {
  const p = lump(size, seed);
  return G(`translate(${f1(x)} ${f1(y)})`, P(closed(p), "#8A5630", ink, 3), P(closed(inLight(p)), EARTH[0]));
};

export const Crater = memo(function Crater({ k }: { k: number }) {
  const R = 172;
  return pictureAt(k, around(R + 16), P(burst(12, R * 0.74, R * 0.99, 9), EARTH_EDGE, ink), P(burst(12, R * 0.6, R * 0.83, 9), "#33170F", ink, 3), P(burst(12, R * 0.46, R * 0.64, 9), "#EFCB9E"));
});

export const MINE_RADIUS = 82;
const ROCKS = [[-0.72, 0.74, 0.36, 3], [0.02, 0.98, 0.42, 8], [0.74, 0.82, 0.34, 5], [-0.3, 1.06, 0.24, 11], [0.44, 1.08, 0.22, 14]] as const;
export const Wreck = memo(function Wreck({ k }: { k: number }) {
  const m = MINE_RADIUS;
  return pictureAt(k, around(m * 1.6), G("rotate(-11)", wreck(m)), ...ROCKS.map(([x, y, s, seed]) => rock(x * m, y * m, s * m, seed)));
});

/** Lumps of earth: where each goes, its size, how it turns. */
export const CLODS = [[-150, -96, 24, -30], [-60, -176, 20, 40], [70, -168, 26, -25], [158, -100, 20, 60], [-168, 40, 18, 70], [166, 54, 18, -50]] as const;
export const Clod = memo(function Clod({ k, n }: { k: number; n: number }) {
  const size = CLODS[n]![2];
  return pictureAt(k, around(size * 1.4), rock(0, 0, size, n + 40));
});

/** The mine breaks along six rays from a centre a little off, each with one jag. */
const RAYS = [8, 74, 128, 186, 246, 312];
const HEART = 200;
const jag = (ray: number, n: number, r: number) => polar(ray + (n % 2 ? -11 : 11), r * 0.52);
const spot = (p: Point) => `${f1(p[0])} ${f1(p[1])}`;

/** The whole screen for 90 ms: amber, a cream star, and the black mine already split. */
export const Flash = memo(function Flash({ width, height, x, y }: { width: number; height: number; x: number; y: number }) {
  const reach = Math.hypot(width, height) * 0.62;
  return picture(width, height, [-x, -y, width, height], B(-x, -y, width, height, 0, amber), P(star({ cx: 0, cy: 0, spikes: 14, inner: reach * 0.42, outer: reach * 0.8, jitter: 0.3, seed: 1 }), cream, ink));
});
export const Silhouette = memo(function Silhouette({ k }: { k: number }) {
  const r = MINE_RADIUS * 1.7;
  return pictureAt(k, around(r * 1.6), ...Array.from({ length: 8 }, (_, i) => horn(r, i * 45 + 12, ink)), C(0, 0, r, ink), ...RAYS.map((a, n) => P(`M${spot(polar(HEART, r * 0.1))}L${spot(jag(a, n, r))}L${spot(polar(a, r))}`, null, cream, 6)));
});

interface Piece {
  x: number;
  y: number;
  /** Way out, in degrees. */
  way: number;
  reach: number;
  art: ReactElement[];
}
/** Piece `n`: its hot edge first (the same shape pushed towards the heart), then the shell and its horns. Around its own middle. */
function piece(n: number, r: number): Piece {
  const a = RAYS[n]!;
  const b = RAYS[(n + 1) % 6]! + (n === 5 ? 360 : 0);
  const way = (a + b) / 2;
  const heart = polar(HEART, r * 0.1);
  const arc = Array.from({ length: 6 }, (_, i) => polar(a + ((b - a) * i) / 5, r));
  const shell: Point[] = [heart, jag(a, n, r), ...arc, jag(b, (n + 1) % 6, r)];
  const [x, y] = polar(way, r * 0.6);
  const back = polar(way + 180, r * 0.17);
  const pushed = (points: Point[], k: number): Point[] => points.map((p) => [p[0] + back[0] * k, p[1] + back[1] * k]);
  const horns = Array.from({ length: 8 }, (_, i) => i * 45 + 12).filter((h) => (h > a + 4 && h < b - 4) || (h + 360 > a + 4 && h + 360 < b - 4));
  const lit = n === 5 || n === 0;
  return {
    x,
    y,
    way,
    reach: r * 1.1,
    art: [
      ...horns.map((h) => horn(r, h)),
      P(closed(pushed(shell, 1)), amber, ink),
      P(closed(pushed([heart, jag(a, n, r), arc[0]!, arc[5]!, jag(b, (n + 1) % 6, r)], 0.5)), coral),
      P(closed(shell), STEEL, ink),
      P(`M${spot(polar(a + 7, r * 0.82))}A${f1(r * 0.82)} ${f1(r * 0.82)} 0 0 1 ${spot(polar(b - 7, r * 0.82))}`, null, lit ? cream : "#4B5F5A", r * 0.09),
    ],
  };
}
export const PIECES: readonly Piece[] = RAYS.map((_, n) => piece(n, MINE_RADIUS * 1.25));
export const Shard = memo(function Shard({ k, n }: { k: number; n: number }) {
  const { x, y, reach, art } = PIECES[n]!;
  return pictureAt(k, around(reach), G(`translate(${f1(-x)} ${f1(-y)})`, ...art));
});

export const Verdict = memo(function Verdict({ text, size, width, height }: { text: string; size: number; width: number; height: number }) {
  return picture(width, height + 8, null, Shout(width / 2, size * 0.8, text, size));
});

/** A mine with a painted band. The one of whoever took the most is open and still hot. One unit is 100 of the drawing. */
export const MINE_ON_SHELF: ShelfObject = {
  wide: 1.44,
  tall: 1.24,
  draw: ({ name, count, tones, hot, unit }) => {
    const q = unit / 100;
    const r = 48;
    const top = -6;
    const bottom = 26;
    const x = (y: number) => Math.sqrt(r * r - y * y);
    const size = Math.max(13 / q, fitSize(name, "numeral", 29, 80));
    const plate = textWidth(name, "numeral", size) > 86 ? textWidth(name, "numeral", size) + 12 : 0;
    const band = all(
      P(`M${f1(-x(top))} ${top}Q0 ${top + 13} ${f1(x(top))} ${top}A${r} ${r} 0 0 1 ${f1(x(bottom))} ${bottom}Q0 ${bottom + 13} ${f1(-x(bottom))} ${bottom}A${r} ${r} 0 0 1 ${f1(-x(top))} ${top}Z`, tones.band, ink),
      P(`M${f1(x(top) - 9)} ${top + 3}L${f1(x(top) - 1.6)} ${top + 1}A${r} ${r} 0 0 1 ${f1(x(bottom) - 1.6)} ${bottom - 1}L${f1(x(bottom) - 10)} ${bottom + 3}Z`, tones.edge),
      plate ? B(-plate / 2, 14.5 - size * 0.65, plate, size * 1.3, 4, tones.band, ink, 3) : null,
      T(0, 14.5 + size * 0.36, name, "numeral", size, ink, "middle"),
    );
    return pictureAt(
      q,
      [-72, -124, 144, 128],
      G(
        `translate(0 ${-r - 1})`,
        hot ? wreck(r, [92, -92, 132, -132]) : all(...[0, 46, 92, -46, -92, 132, -132].map((a) => horn(r * 0.94, a)), C(0, 0, r, STEEL, ink), sheen(r)),
        band,
        hot ? Shout(0, -13, count, 46) : T(0, -12, count, "numeral", 34, cream, "middle"),
      ),
    );
  },
};
