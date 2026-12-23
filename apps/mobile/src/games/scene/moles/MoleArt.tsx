import { memo } from "react";
import { paint, personTones, type PersonTones } from "../colours";
import { all, B, C, G, OUT, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { f1, polyline, rad, seeded, type Point } from "../shapes";
import { HELMET, lensOf, tangents, type Disc, type GardenLayout, type Spot } from "./layout";
import { CLODS } from "./steps";

const { ink, cream, amber } = paint;
export const EARTH = "#A5673A";
const EARTH_SHADE = "#7E4928";
const EARTH_LIT = "#CB8D59";
const PIT = "#3E2114";
const GRASS = "#4E9A47";
const GRASS_SHADE = "#37753A";
const CARROT = "#F0802F";
const CARROT_SHADE = "#C65A1C";
const WOOD = "#C98A4F";
const WOOD_SHADE = "#96602F";
const STEEL = "#B9D0CB";
const STEEL_SHADE = "#7F9C96";
const PAW = "#F0A79B";
const PAW_SHADE = "#CE7A6E";
const LENS = "#4F7A78";
const DRUM = "#33413E";
/** The light of a lamp on a wall: one flat warm cream. */
export const LIT = "#FBE7A6";
const BEAM = "#E3B95E";
const BEAM_DANGER = "#D88A4A";

const { shell, lens, lamp } = HELMET;
/** Half of the shell, at its foot. */
const HALF = 123;

/** The helmet without its light, around the middle of its brim. */
function helmet(tones: PersonTones, name: string | null, o: number) {
  const dome = `M${-HALF} 0C${-HALF} -93 -81 ${-shell} 0 ${-shell}S${HALF} -93 ${HALF} 0Z`;
  const size = name ? fitSize(name, "numeral", 84, HALF * 1.62) : 0;
  return all(
    P(dome, tones.band),
    P("M57 -135C106 -102 123 -63 123 0H94C98 -54 89 -102 57 -135Z", tones.edge),
    P("M-106 -45C-98 -84 -84 -105 -64 -122", null, cream, 11),
    P(dome, null, ink, o),
    P("M-34 -153C-34 -165 34 -165 34 -153L40 -105H-40Z", tones.edge, ink, o),
    P("M30 -153C86 -168 125 -105 121 -45", null, ink, 9),
    name ? T(0, -70 + size * 0.36, name, "numeral", size, ink, "middle") : null,
    P("M-125 -16C-105 -31 105 -31 125 -16C159 -7 162 16 135 16C75 26 -75 26 -135 16C-162 16 -159 -7 -125 -16Z", tones.band, ink, o),
    P("M-140 8C-75 19 75 19 140 8", null, tones.edge, 8),
  );
}

/** The lamp on it: dark, or on, or with a number in it. */
function light(on: boolean, o: number, r: number = lamp, text?: string) {
  const size = text ? fitSize(text, "numeral", r * 1.16, r * 1.02) : 0;
  return all(
    B(-r * 0.5, r * 0.6, r, r * 0.55, 4, DRUM, ink, o),
    C(0, 0, r, amber, ink, o),
    P(`M${f1(r * 0.5)} ${f1(-r * 0.8)}A${f1(r * 0.94)} ${f1(r * 0.94)} 0 0 1 ${f1(-r * 0.3)} ${f1(r * 0.89)}A${f1(r * 1.1)} ${f1(r * 1.1)} 0 0 0 ${f1(r * 0.5)} ${f1(-r * 0.8)}Z`, "#C98A1C"),
    C(0, 0, r * 0.66, on ? LIT : LENS, ink, o * 0.8),
    text ? T(0, size * 0.36, text, "numeral", size, on ? ink : cream, "middle") : on ? C(0, 0, r * 0.3, "#FFFDF3") : P(`M${f1(-r * 0.38)} 0A${f1(r * 0.4)} ${f1(r * 0.4)} 0 0 1 0 ${f1(-r * 0.38)}`, null, cream, 7),
  );
}

export const Helmet = memo(function Helmet({ id, name, k }: { id: string; name: string; k: number }) {
  return pictureAt(k, [-166, -172, 332, 204], helmet(personTones(id), name, OUT / Math.max(0.5, k)));
});
/** Around its own middle. */
export const Lamp = memo(function Lamp({ on, k }: { on: boolean; k: number }) {
  return pictureAt(k, [-50, -50, 100, 106], light(on, OUT / Math.max(0.5, k)));
});

/** The beams and the disc on the wall, `at` being the point around which they grow. */
export const Light = memo(function Light({ disc, from, at, danger = false }: { disc: Disc; from: readonly Spot[]; at: { x: number; y: number }; danger?: boolean }) {
  const reach = Math.max(...from.map((s) => lensOf(s).y), disc.y + disc.ry);
  const left = Math.min(disc.x - disc.rx, ...from.map((s) => s.x)) - 4;
  const right = Math.max(disc.x + disc.rx, ...from.map((s) => s.x)) + 44;
  const top = disc.y - disc.ry - 2;
  return pictureAt(
    1,
    [left - at.x, top - at.y, right - left, reach - top + 4],
    ...from.map((spot) => {
      const lensAt = lensOf(spot);
      const [a, b] = tangents(disc, lensAt);
      const way = Math.atan2(disc.y - lensAt.y, disc.x - lensAt.x) + Math.PI / 2;
      const w = lamp * spot.k * 0.62;
      const side: Point = [Math.cos(way) * w, Math.sin(way) * w];
      const near = (p: readonly [number, number], s: 1 | -1): Point => [lensAt.x + side[0] * s - at.x, lensAt.y + side[1] * s - at.y];
      const far = (p: readonly [number, number]): Point => [p[0] - at.x, p[1] - at.y];
      // The tangent that is on the same side as its edge of the lens.
      const aligned = (a[0] - lensAt.x) * side[0] + (a[1] - lensAt.y) * side[1] > 0;
      return P(polyline([near(a, 1), far(aligned ? a : b), far(aligned ? b : a), near(b, -1)], true), danger ? BEAM_DANGER : BEAM);
    }),
    G(`translate(${f1(disc.x - at.x)} ${f1(disc.y - at.y)}) scale(1 ${(disc.ry / disc.rx).toFixed(4)})`, C(0, 0, disc.rx, LIT)),
  );
});

/** The front of the molehill, across the whole drawing. Its top is at `y`. */
export const Mound = memo(function Mound({ width: W, y, base }: { width: number; y: number; base: number }) {
  const h = base - y + 10;
  const a = 26;
  const under = a + Math.min(84, Math.max(20, h * 0.5));
  const stone = (x: number, at: number, r: number) => (at + r < h - 12 ? P(`M${f1(x - r)} ${at}C${f1(x - r)} ${f1(at - r * 0.8)} ${f1(x + r)} ${f1(at - r * 0.9)} ${f1(x + r)} ${at}Z`, EARTH_LIT, ink, 3) : null);
  return pictureAt(
    1,
    [-8, -6, W + 16, h + 8],
    P(`M-8 ${f1(h + 8)}V${a + 44}C${f1(W * 0.06)} ${a + 34} ${f1(W * 0.08)} ${a + 4} ${f1(W * 0.2)} ${a - 6}C${f1(W * 0.27)} 2 ${f1(W * 0.36)} 6 ${f1(W / 2)} 10S${f1(W * 0.75)} 0 ${f1(W * 0.82)} ${a - 4}C${f1(W * 0.92)} ${a + 6} ${f1(W * 0.94)} ${a + 34} ${W + 8} ${a + 46}V${f1(h + 8)}Z`, EARTH, ink),
    P(`M-4 ${f1(h + 8)}V${f1(under)}C${f1(W * 0.2)} ${f1(under - 26)} ${f1(W * 0.36)} ${f1(under - 6)} ${f1(W * 0.55)} ${f1(under - 18)}S${f1(W * 0.85)} ${f1(under - 24)} ${W + 4} ${f1(under - 6)}V${f1(h + 8)}Z`, EARTH_SHADE),
    stone(W * 0.2, a + 28, 14),
    stone(W * 0.74, a + 36, 11),
    stone(W * 0.52, a + 34, 7),
  );
});

/** A mole's hand over the edge of the hole. */
export const Paw = memo(function Paw({ side, k }: { side: 1 | -1; k: number }) {
  return pictureAt(
    k,
    [-66, -72, 132, 134],
    G(
      `scale(${side} 1) rotate(8)`,
      P("M-40 -8C-46 -40 -24 -58 4 -56C34 -54 48 -32 42 -4Z", PAW, ink, 4),
      P("M16 -54C38 -48 46 -28 40 -6H24C32 -24 28 -44 16 -54Z", PAW_SHADE),
      ...(
        [
          [-31, 2, 10],
          [-10, 8, 3],
          [12, 7, -4],
          [33, 0, -12],
        ] as const
      ).map(([x, y, a]) => G(`translate(${x} ${y}) rotate(${a})`, P("M-7.5 12C-8 26 -4 38 1 44C5 36 8 26 7.5 12Z", cream, ink, 3.4), B(-11.5, -17, 23, 34, 11, PAW, ink, 3.8))),
      P("M-34 -12C-20 -8 14 -8 36 -14L34 -24H-34Z", PAW),
    ),
  );
});

/** A painted board on a stake, around the middle of the board. */
export const Sign = memo(function Sign({ id, name, width: w, height: h, size, stake }: { id: string; name: string; width: number; height: number; size: number; stake: number }) {
  const tones = personTones(id);
  return pictureAt(
    1,
    [-w / 2 - 2, -h / 2 - 2, w + 4, h + stake + 4],
    B(-7, h / 2 - 10, 14, stake + 8, 1, WOOD, ink),
    G(`translate(${f1(-w / 2)} ${f1(-h / 2)})`, P(`M4 5L${f1(w - 3)} 3L${f1(w - 5)} ${f1(h - 4)}L3 ${f1(h - 3)}Z`, tones.band, ink), P(`M5.5 ${f1(h - 13)}L${f1(w - 6)} ${f1(h - 14)}L${f1(w - 6.6)} ${f1(h - 5.6)}L5 ${f1(h - 4.8)}Z`, tones.edge)),
    T(0, -2 + size * 0.355, name, "numeral", size, ink, "middle"),
  );
});

const hill = (w: number, h: number) =>
  all(
    P(`M2 ${f1(h)}C${f1(w * 0.06)} ${f1(h * 0.62)} ${f1(w * 0.16)} ${f1(h * 0.5)} ${f1(w * 0.25)} ${f1(h * 0.42)}C${f1(w * 0.3)} ${f1(h * 0.06)} ${f1(w * 0.62)} ${f1(-h * 0.04)} ${f1(w * 0.72)} ${f1(h * 0.36)}C${f1(w * 0.86)} ${f1(h * 0.46)} ${f1(w * 0.95)} ${f1(h * 0.66)} ${f1(w - 2)} ${f1(h)}Z`, EARTH, ink),
    P(`M${f1(w * 0.1)} ${f1(h - 1.7)}C${f1(w * 0.3)} ${f1(h * 0.6)} ${f1(w * 0.6)} ${f1(h * 0.86)} ${f1(w * 0.93)} ${f1(h - 1.7)}Z`, EARTH_SHADE),
    P(`M${f1(w * 0.36)} ${f1(h * 0.36)}C${f1(w * 0.42)} ${f1(h * 0.2)} ${f1(w * 0.5)} ${f1(h * 0.18)} ${f1(w * 0.56)} ${f1(h * 0.22)}`, null, EARTH_LIT, 4),
  );
export const Hill = memo(function Hill({ width, height }: { width: number; height: number }) {
  return picture(width, height + 2, null, hill(width, height));
});
/** Somebody was dug out of here: their place stays, empty. */
export const Pit = memo(function Pit({ width: w, height: h }: { width: number; height: number }) {
  const y = h * 0.6;
  return picture(
    w,
    h + 2,
    null,
    P(`M3 ${f1(h * 0.78)}C${f1(w * 0.04)} ${f1(h * 0.3)} ${f1(w * 0.3)} ${f1(h * 0.2)} ${f1(w * 0.5)} ${f1(h * 0.22)}S${f1(w * 0.98)} ${f1(h * 0.36)} ${f1(w - 3)} ${f1(h * 0.8)}C${f1(w * 0.86)} ${f1(h * 1.04)} ${f1(w * 0.14)} ${f1(h * 1.04)} 3 ${f1(h * 0.78)}Z`, EARTH, ink),
    G(`translate(${f1(w / 2)} ${f1(y)}) scale(1 ${f1((h * 0.24) / (w * 0.36) + 0.001)})`, C(0, 0, w * 0.36, PIT)),
    P(`M${f1(w * 0.17)} ${f1(h * 0.66)}C${f1(w * 0.3)} ${f1(h * 0.9)} ${f1(w * 0.7)} ${f1(h * 0.9)} ${f1(w * 0.83)} ${f1(h * 0.66)}`, null, EARTH_SHADE, 5),
  );
});

/** A shovel around the tip of its blade, 380 long. */
export const Shovel = memo(function Shovel({ k }: { k: number }) {
  const long = 380;
  return pictureAt(
    k,
    [-50, -long - 8, 100, long + 14],
    B(-8, 20 - long, 16, long - 90, 0, WOOD, ink),
    B(1, 22 - long, 5, long - 94, 0, WOOD_SHADE),
    P(`M-34 ${6 - long}H34L24 ${34 - long}H-24Z`, null, ink, 18),
    P(`M-34 ${6 - long}H34L24 ${34 - long}H-24Z`, null, paint.vermilion, 10),
    P("M-46 -112H-14V-128H14V-112H46V-54C46 -26 20 -8 0 0C-20 -8 -46 -26 -46 -54Z", STEEL, ink),
    P("M10 -109H44V-54C44 -28 20 -11 4 -4C18 -30 20 -70 10 -109Z", STEEL_SHADE),
    P("M-30 -96V-58", null, cream, 8),
  );
});

/** Everybody's rubber boot, in their colour: all there was. Around the middle of its sole. */
export const Boot = memo(function Boot({ id, k }: { id: string; k: number }) {
  const { band, edge } = personTones(id);
  return pictureAt(
    k,
    [-60, -188, 162, 200],
    P("M-52 -172L22 -178C24 -130 22 -100 28 -78C44 -66 84 -62 92 -34C96 -20 94 -10 92 0H-46C-50 -50 -46 -120 -52 -172Z", band, ink),
    P("M6 -174L20 -175C22 -130 20 -100 26 -77C42 -64 82 -60 90 -34C92 -26 92 -20 91 -14H20C34 -40 8 -90 6 -174Z", edge),
    P("M-54 -176L24 -182L26 -158L-52 -150Z", cream, ink),
    P("M-48 -12H94L92 6H-46Z", "#26312F", ink),
    P("M-34 -132C-34 -100 -34 -80 -34 -56", null, cream, 9),
  );
});

export const Clod = memo(function Clod({ i }: { i: number }) {
  const { r } = CLODS[i]!;
  const random = seeded(i + 40);
  const points = [0, 1, 2, 3, 4, 5].map((n): Point => {
    const a = rad(n * 60 + random() * 24);
    const far = r * (0.78 + random() * 0.3);
    return [Math.cos(a) * far, Math.sin(a) * far];
  });
  const box = r * 1.4;
  return pictureAt(1, [-box, -box, 2 * box, 2 * box], P(polyline(points, true), EARTH, ink, 3), P(polyline([points[4]!, points[5]!, points[0]!, [points[1]![0] * 0.3, points[1]![1] * 0.3]], true), EARTH_LIT));
});

/** A carrot from the line of its shoulders, its leaves above. */
export const Carrot = memo(function Carrot({ width: w, height: h }: { width: number; height: number }) {
  const s = OUT / 2;
  const leaf = (turn: number, size: number, colour: string) => G(`translate(${f1(w / 2)} 6) rotate(${turn}) scale(${((size * w) / 150).toFixed(3)})`, P("M0 8C-16 -14 -20 -40 -12 -58C-22 -62 -20 -82 -6 -84C-6 -100 10 -100 10 -84C22 -80 22 -62 12 -56C20 -38 14 -14 0 8Z", colour, ink, (OUT * 150) / (w * size)));
  const body = `M${s} ${f1(h * 0.11)}C${s} -4 ${f1(w * 0.3)} -2 ${f1(w / 2)} 2S${f1(w - s)} -4 ${f1(w - s)} ${f1(h * 0.11)}C${f1(w - s)} ${f1(h * 0.42)} ${f1(w * 0.68)} ${f1(h * 0.8)} ${f1(w / 2)} ${f1(h)}C${f1(w * 0.32)} ${f1(h * 0.8)} ${s} ${f1(h * 0.42)} ${s} ${f1(h * 0.11)}Z`;
  return pictureAt(
    1,
    [-w / 2 - 20, -w * 0.8, w + 40, h + w * 0.8 + 4],
    G(
      `translate(${f1(-w / 2)} 0)`,
      leaf(-34, 0.95, GRASS_SHADE),
      leaf(34, 0.95, GRASS_SHADE),
      leaf(0, 1.1, GRASS),
      P(body, CARROT),
      P(`M${f1(w * 0.74)} ${f1(h * 0.012)}C${f1(w * 0.88)} 0 ${f1(w - s)} ${f1(h * 0.03)} ${f1(w - s)} ${f1(h * 0.11)}C${f1(w - s)} ${f1(h * 0.42)} ${f1(w * 0.68)} ${f1(h * 0.8)} ${f1(w / 2)} ${f1(h)}C${f1(w * 0.62)} ${f1(h * 0.7)} ${f1(w * 0.82)} ${f1(h * 0.4)} ${f1(w * 0.74)} ${f1(h * 0.012)}Z`, CARROT_SHADE),
      P(`M${f1(w * 0.16)} ${f1(h * 0.07)}C${f1(w * 0.13)} ${f1(h * 0.16)} ${f1(w * 0.14)} ${f1(h * 0.22)} ${f1(w * 0.17)} ${f1(h * 0.3)}`, null, "#FFC38A", w * 0.066),
      P(`M${f1(w * 0.36)} ${f1(h * 0.24)}H${f1(w * 0.58)}M${f1(w * 0.22)} ${f1(h * 0.42)}H${f1(w * 0.42)}M${f1(w * 0.5)} ${f1(h * 0.52)}H${f1(w * 0.66)}`, null, ink, w * 0.033),
      P(body, null, ink),
    ),
  );
});

/** Grass from `y` down. */
export const Lawn = memo(function Lawn({ width: W, height: h }: { width: number; height: number }) {
  return pictureAt(1, [-8, -10, W + 16, h + 20], P(`M-8 ${f1(h + 8)}V10C${f1(W * 0.2)} -8 ${f1(W * 0.5)} -2 ${W + 8} 4V${f1(h + 8)}Z`, GRASS, ink), P(`M-4 ${f1(h + 8)}V${f1(h * 0.42 + 10)}C${f1(W * 0.3)} ${f1(h * 0.42 - 8)} ${f1(W * 0.6)} ${f1(h * 0.42 + 12)} ${W + 4} ${f1(h * 0.42)}V${f1(h + 8)}Z`, GRASS_SHADE));
});
/** The earth the carrot goes into, drawn in front of it. */
export const Bed = memo(function Bed({ half: a }: { half: number }) {
  return pictureAt(1, [-a - 4, -6, 2 * a + 8, 68], P(`M${-a} 40C${f1(-a * 0.9)} 10 ${f1(-a * 0.66)} -2 ${f1(-a * 0.5)} 8C${f1(-a * 0.2)} 22 ${f1(a * 0.2)} 22 ${f1(a * 0.5)} 8C${f1(a * 0.66)} -2 ${f1(a * 0.92)} 12 ${f1(a)} 42C${f1(a * 0.4)} 56 ${f1(-a * 0.4)} 56 ${f1(-a)} 40Z`, EARTH, ink), P(`M${f1(-a * 0.92)} 38C${f1(-a * 0.3)} 28 ${f1(a * 0.3)} 44 ${f1(a * 0.93)} 38C${f1(a * 0.4)} 53 ${f1(-a * 0.4)} 53 ${f1(-a * 0.92)} 38Z`, EARTH_SHADE));
});

/** The field: a darker strip for every other row. */
export const Field = memo(function Field({ width: W, base, layout }: { width: number; base: number; layout: GardenLayout }) {
  const { grass, cells } = layout;
  const rows = [...new Set(cells.map((c) => c.y))];
  const each = (cells[0]?.height ?? 0) + 6;
  const bottom = base + 8;
  return picture(
    W,
    bottom,
    null,
    P(`M-8 ${f1(bottom)}V${f1(grass + 18)}C${f1(W * 0.25)} ${f1(grass - 20)} ${f1(W * 0.6)} ${f1(grass + 18)} ${W + 8} ${f1(grass - 4)}V${f1(bottom)}Z`, GRASS, ink),
    ...rows.map((y, i) => (i % 2 ? P(`M0 ${f1(y + 2)}C${f1(W * 0.3)} ${f1(y - 9)} ${f1(W * 0.6)} ${f1(y + 12)} ${W} ${f1(y)}V${f1(y + each + 4)}H0Z`, GRASS_SHADE) : null)),
  );
});

/** Two sentences on one paper. */
export const Note = memo(function Note({ width: w, height: h, lines, size }: { width: number; height: number; lines: readonly string[]; size: number }) {
  const pitch = size * 1.32;
  const from = (h - 6 - pitch * lines.length) / 2;
  return picture(w, h, null, B(6, 7, w - 8, h - 8, 5, ink), B(1.75, 1.75, w - 8, h - 9, 5, cream, ink), ...lines.map((line, i) => T(18, from + size * 0.98 + i * pitch, line, "title", size, ink)));
});

/** A helmet each, the number in its lamp. Only the first one is lit. */
export const HELMET_ON_SHELF: ShelfObject = {
  wide: 1.08,
  tall: 0.9,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = (unit / 100) * 0.335;
    const size = Math.max(13 / k, fitSize(name, "numeral", 72, 196));
    return pictureAt(k, [-166, -262, 332, 286], G("translate(0 -20)", helmet(tones, null, 9), T(0, -64 + size * 0.36, name, "numeral", size, ink, "middle"), G(`translate(0 ${-lens - 22})`, light(hot, 9, 56, count))));
  },
};
