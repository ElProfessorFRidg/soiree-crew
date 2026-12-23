import { memo } from "react";
import { strokePath, type Stroke } from "@crew/games";
import type { ReactElement } from "react";
import { bigWords } from "../bigWords";
import { paint, personTones, type PersonTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, seeded, star, type Point } from "../shapes";
import { cap, HEAVY, HOLES, nameEnd, PAD, pencilName, TEETH, tip, type SheetSpot } from "./layout";
import { STUB, stubRoom, type ScoreRow } from "./room";
import { SPLINTERS } from "./steps";

const { ink, cream } = paint;
export const SHEET = "#F6F1E4";
const PILE = "#D9D0B8";
const LINES = "#A79B7C";
const WOOD = "#F2CE98";
const WOOD_SHADE = "#CF9E60";
const RUBBER = "#F28E80";
const RUBBER_SHADE = "#C8604F";
const BOARD = "#8A5A34";
const STEEL = "#D7DEDA";
/** On the table and on the wall: where something is, there is less light. */
const SHADOW = "#0F141355";

const lit = new Map<string, string>();
/** The side of a pencil that faces the lamp. */
function lighter(hex: string): string {
  const kept = lit.get(hex);
  if (kept) return kept;
  const made = `#${[1, 3, 5].map((i) => Math.round(255 - (255 - Number.parseInt(hex.slice(i, i + 2), 16)) * 0.55).toString(16).padStart(2, "0")).join("")}`;
  lit.set(hex, made);
  return made;
}

// ---- pencils

/** An end of the wood: straight, or broken. */
type Edge = { x: number; teeth?: boolean };
const teethOf = (x: number, thick: number): Point[] => TEETH.map((out, i) => [x + (out * thick) / 90, (thick * i) / (TEETH.length - 1)]);
function edgeAt({ x, teeth }: Edge, thick: number, y: number): number {
  if (!teeth) return x;
  const points = teethOf(x, thick);
  const step = Math.min(points.length - 2, Math.max(0, Math.floor((y / thick) * (points.length - 1))));
  const [a, b] = [points[step]!, points[step + 1]!];
  return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
}
/** The points of an edge between two heights, from the top. */
const along = (edge: Edge, thick: number, from: number, to: number): string[] => [
  `${f1(edgeAt(edge, thick, from))} ${f1(from)}`,
  ...(edge.teeth ? teethOf(edge.x, thick).filter(([, y]) => y > from && y < to).map(([x, y]) => `${f1(x)} ${f1(y)}`) : []),
  `${f1(edgeAt(edge, thick, to))} ${f1(to)}`,
];
const strip = (from: Edge, to: Edge, thick: number, top: number, foot: number, fill: string) => P(`M${along(from, thick, top, foot).join("L")}L${along(to, thick, top, foot).reverse().join("L")}Z`, fill);

const outline = (thick: number) => (thick > 40 ? HEAVY : 3.5);

/** The painted wood between two edges, in three hard facets. */
function shaft(tones: PersonTones, thick: number, from: Edge, to: Edge): ReactElement {
  const o = outline(thick);
  const s = o / 2;
  return all(
    strip(from, to, thick, s, thick - s, tones.band),
    strip(from, to, thick, s, s + thick * 0.2, lighter(tones.band)),
    strip(from, to, thick, thick * 0.72, thick - s, tones.edge),
    P(`M${f1(edgeAt(from, thick, s))} ${s}H${f1(edgeAt(to, thick, s))}M${f1(edgeAt(from, thick, thick - s))} ${f1(thick - s)}H${f1(edgeAt(to, thick, thick - s))}`, null, ink, o),
  );
}

/** Rubber and ring. */
function rubber(thick: number): ReactElement {
  const o = outline(thick);
  const s = o / 2;
  const c = cap(thick);
  const r = c * 0.52;
  const t = thick;
  return all(
    P(`M${f1(r + 4)} ${s}H${f1(s + t * 0.24)}Q${s} ${s} ${s} ${f1(s + t * 0.24)}V${f1(t - s - t * 0.24)}Q${s} ${f1(t - s)} ${f1(s + t * 0.24)} ${f1(t - s)}H${f1(r + 4)}Z`, RUBBER, ink, o),
    P(`M${f1(r)} ${f1(t * 0.7)}H${o}V${f1(t * 0.76)}Q${o} ${f1(t - o)} ${f1(o + t * 0.2)} ${f1(t - o)}H${f1(r)}Z`, RUBBER_SHADE),
    B(r, s, c - r, t - o, 2, paint.creamShade, ink, o),
    P(`M${f1(r + (c - r) * 0.36)} ${o}V${f1(t - o)}M${f1(r + (c - r) * 0.68)} ${o}V${f1(t - o)}`, null, ink, Math.max(2, o * 0.6)),
  );
}

function point(thick: number): ReactElement {
  const o = outline(thick);
  const s = o / 2;
  const t = tip(thick);
  const h = thick;
  const e = h * 0.2;
  const waves = `C${f1(-e)} ${f1(h * 0.86)} ${f1(-e)} ${f1(h * 0.74)} 0 ${f1(h * 0.72)}C${f1(-e * 1.3)} ${f1(h * 0.6)} ${f1(-e * 1.3)} ${f1(h * 0.38)} 0 ${f1(h * 0.28)}C${f1(-e)} ${f1(h * 0.24)} ${f1(-e)} ${f1(h * 0.14)} 0 ${s}`;
  return all(
    P(`M0 ${s}L${f1(t - s)} ${f1(h / 2)}L0 ${f1(h - s)}${waves}Z`, WOOD),
    P(`M${f1(-e / 2)} ${f1(h * 0.76)}L${f1(t * 0.9)} ${f1(h * 0.52)}L0 ${f1(h - s)}C${f1(-e / 2)} ${f1(h * 0.9)} ${f1(-e * 0.6)} ${f1(h * 0.82)} ${f1(-e / 2)} ${f1(h * 0.76)}Z`, WOOD_SHADE),
    P(`M${f1(t * 0.68)} ${f1(h * 0.33)}L${f1(t - s)} ${f1(h / 2)}L${f1(t * 0.68)} ${f1(h * 0.67)}Z`, ink, ink, o * 0.7),
    P(`M0 ${s}L${f1(t - s)} ${f1(h / 2)}L0 ${f1(h - s)}`, null, ink, o),
    P(`M0 ${f1(h - s)}${waves}`, null, ink, o * 0.6),
  );
}

function label(name: string, thick: number, room?: number): ReactElement {
  const size = pencilName(name, thick, room);
  return T(cap(thick) + thick * 0.28, thick * 0.46 + size * 0.355, name, "numeral", size);
}

const splinters = (x: number, thick: number, by: number) =>
  all(
    ...[ink, WOOD].map((colour, i) => {
      const inside = 2 + i;
      const line = teethOf(x, thick).map(([px, py]) => `${f1(px + by * i)} ${f1(Math.min(thick - inside, Math.max(inside, py)))}`);
      return P(`M${line.join("L")}`, null, colour, (i ? 0.066 : 0.145) * thick);
    }),
  );

/** A whole pencil, lying on its side. Its left end is at 0. */
export const Pencil = memo(function Pencil({ id, length, thick, name, room }: { id: string; length: number; thick: number; name?: string; /** For the name. */ room?: number }) {
  const end = length - tip(thick);
  return picture(length, thick, null, shaft(personTones(id), thick, { x: cap(thick) - 2 }, { x: end + 2 }), rubber(thick), name ? label(name, thick, room) : null, G(`translate(${f1(end)} 0)`, point(thick)));
});
/** The same in two pieces, so that it can get shorter: what slides, and the point. */
export const Shaft = memo(function Shaft({ id, length, thick, name }: { id: string; length: number; thick: number; name: string }) {
  return picture(length, thick, null, shaft(personTones(id), thick, { x: cap(thick) - 2 }, { x: length }), rubber(thick), label(name, thick));
});
export const PencilPoint = memo(function PencilPoint({ thick }: { thick: number }) {
  return pictureAt(1, [-thick * 0.3, 0, tip(thick) + thick * 0.3, thick], point(thick));
});
/** Where it is going to break. */
export const CrackLines = memo(function CrackLines({ x, thick: t, count }: { x: number; thick: number; count: number }) {
  const w = 2.6;
  return pictureAt(
    1,
    [0, 0, x + t, t],
    P(`M${f1(x)} 3l${f1(-t * 0.1)} ${f1(t * 0.2)}l${f1(t * 0.17)} ${f1(t * 0.13)}l${f1(-t * 0.12)} ${f1(t * 0.17)}`, null, ink, w),
    count > 1 ? P(`M${f1(x - t * 0.05)} ${f1(t * 0.5)}l${f1(t * 0.16)} ${f1(t * 0.14)}l${f1(-t * 0.16)} ${f1(t * 0.14)}l${f1(t * 0.1)} ${f1(t * 0.18)}`, null, ink, w) : null,
    count > 2 ? P(`M${f1(x + t * 0.06)} ${f1(t * 0.36)}l${f1(t * 0.2)} ${f1(-t * 0.1)}M${f1(x - t * 0.02)} ${f1(t * 0.6)}l${f1(-t * 0.2)} ${f1(t * 0.12)}`, null, ink, w) : null,
  );
});

/** For the name, on the half that has it. */
export const halfRoom = (length: number, thick: number) => length - cap(thick) - thick * 0.62;
/** One side of the break, drawn around the middle of the break. */
export const Half = memo(function Half({ id, length, thick, name }: { id: string; length: number; thick: number; /** The half that has it. */ name?: string }) {
  const tones = personTones(id);
  if (name !== undefined)
    return pictureAt(1, [-length, -thick / 2, length + thick * 0.4, thick], G(`translate(${f1(-length)} ${f1(-thick / 2)})`, shaft(tones, thick, { x: cap(thick) - 2 }, { x: length, teeth: true }), rubber(thick), label(name, thick, halfRoom(length, thick)), splinters(length, thick, -1)));
  const end = length - tip(thick);
  return pictureAt(1, [-thick * 0.3, -thick / 2, length + thick * 0.3, thick], G(`translate(0 ${f1(-thick / 2)})`, shaft(tones, thick, { x: 0, teeth: true }, { x: end + 2 }), splinters(0, thick, 1), G(`translate(${f1(end)} 0)`, point(thick))));
});

export const Snap = memo(function Snap({ k }: { k: number }) {
  return pictureAt(k, [-200, -200, 400, 400], P(star({ cx: 0, cy: 0, spikes: 12, inner: 80, outer: 170, jitter: 0.16, seed: 4 }), cream, ink, HEAVY), P(star({ cx: 0, cy: 0, spikes: 10, inner: 44, outer: 104, jitter: 0.14, seed: 6 }), paint.amber));
});
export const Splinter = memo(function Splinter({ id, index }: { id: string; index: number }) {
  const length = SPLINTERS[index]![2];
  return pictureAt(1, [-length / 2 - 2, -9, length + 4, 18], G(`translate(${-length / 2} -7)`, P(`M0 6L${f1(length * 0.7)} 0L${length} 7L${f1(length * 0.5)} 13Z`, index % 3 ? WOOD : personTones(id).band, ink, 3)));
});

// ---- the pad

/** Board, pile of sheets and the top one. */
export const PadBody = memo(function PadBody({ width: w, height: h }: { width: number; height: number }) {
  const s = HEAVY / 2;
  const piles = [1, 2].map((i) => P(`M12 ${f1(h - s - 10 - i * 4.6)}H${f1(w - 12)}`, null, LINES, 2));
  return pictureAt(1, [0, 0, w + 4, h + 8], B(8, 10, w - 8, h - 6, 12, SHADOW), B(s, s + 14, w - HEAVY, h - HEAVY - 14, 12, BOARD, ink, HEAVY), B(s, s + 10, w - HEAVY, h - HEAVY - 16, 10, PILE, ink, HEAVY), ...piles, B(s, s + 10, w - HEAVY, h - HEAVY - 13 - PAD.pile, 9, SHEET, ink, HEAVY));
});

const holes = (width: number) => {
  const count = Math.max(4, Math.round(width / 36));
  return { count, step: (width - 44) / (count - 1) };
};
export const Rings = memo(function Rings({ width }: { width: number }) {
  const { count, step } = holes(width);
  const ring = (x: number) =>
    all(
      C(x, 24, 5, ink),
      P(`M${f1(x)} 24C${f1(x - 9)} 12 ${f1(x - 8)} -3 ${f1(x)} -3S${f1(x + 7)} 4 ${f1(x + 4)} 12`, null, ink, 8.5),
      P(`M${f1(x)} 23C${f1(x - 9)} 12 ${f1(x - 8)} -3 ${f1(x)} -3S${f1(x + 7)} 4 ${f1(x + 4)} 11`, null, STEEL, 4),
    );
  return pictureAt(1, [0, -10, width, 42], ...Array.from({ length: count }, (_, i) => ring(22 + i * step)));
});

export const Cover = memo(function Cover({ id, name, width: w, height: h }: { id: string; name: string; width: number; height: number }) {
  const tones = personTones(id);
  const size = fitSize(name, "numeral", Math.min(170, h * 0.42), w - 76);
  return picture(w, h, null, B(HEAVY / 2, HEAVY / 2, w - HEAVY, h - HEAVY, 9, tones.band, ink, HEAVY), B(18, 28, w - 36, h - 46, 4, null, tones.edge, 5), T(w / 2, h * 0.44 + size * 0.355, name, "numeral", size, ink, "middle"));
});

/** The word, for one pair of eyes. `foot`: where its room ends. */
export const Page = memo(function Page({ top, word, width: w, height: h, foot }: { top: string; word: string; width: number; height: number; foot: number }) {
  const small = Math.min(22, h * 0.1);
  const from = h * 0.1 + small * 1.5;
  const room = foot - from;
  const big = bigWords(word, w - 40, room, Math.min(170, w * 0.27), 3);
  const down = from + Math.max(0, (room - big.lines.length * big.pitch) / 2);
  return picture(w, h, null, T(w / 2, h * 0.1 + small, top, "bold", small, "#4C5552", "middle"), ...big.lines.map((line, i) => T(w / 2, down + big.size * 0.8 + i * big.pitch, line, "numeral", big.size, ink, "middle")));
});

// ---- what was drawn

/** One stroke. The finished ones are not computed again for every point of the one being drawn. */
export const StrokeLine = memo(function StrokeLine({ stroke, width, height }: { stroke: Stroke; width: number; height: number }) {
  return P(strokePath(stroke.points, width, height), null, stroke.colour, stroke.width * width);
});

/** Everything that was drawn, at the size it was drawn. */
export const Drawn = memo(function Drawn({ strokes, width, height }: { strokes: readonly Stroke[]; width: number; height: number }) {
  return picture(width, height, null, ...strokes.map((stroke) => <StrokeLine key={stroke.id} stroke={stroke} width={width} height={height} />));
});

/** The top of a torn sheet: the holes of the spiral are open. */
function torn(w: number, h: number): string {
  const { count, step } = holes(w);
  const random = seeded(5);
  let d = "M3 14";
  for (let i = 0; i < count; i++) {
    const x = 22 + i * step;
    d += `L${f1(x - 7)} ${f1(6 + random() * 6)}L${f1(x - 5)} ${f1(17 + random() * 3)}Q${f1(x)} 23 ${f1(x + 5)} ${f1(17 + random() * 3)}L${f1(x + 7)} ${f1(4 + random() * 7)}`;
  }
  return `${d}L${f1(w - 3)} 13V${f1(h - 3)}H3Z`;
}

/** Drawn from the middle of its torn edge. `above`: the word is over the drawing, where nothing will hide it. */
export const TornSheet = memo(function TornSheet({ spot, canvas, strokes, above = false }: { spot: SheetSpot; canvas: { width: number; height: number }; strokes: readonly Stroke[]; above?: boolean }) {
  const { width: w, height: h, k, line } = spot;
  const d = torn(w, h);
  return pictureAt(
    1,
    [-w / 2, 0, w + 10, h + 12],
    G(
      `translate(${f1(-w / 2)} 0)`,
      G("translate(7 9)", P(d, SHADOW)),
      P(d, SHEET, ink, HEAVY),
      G(`translate(${f1(PAD.side * k)} ${f1(HOLES * k + 4 + (above ? line - 10 : 0))}) scale(${k.toFixed(3)})`, ...strokes.map((stroke) => <StrokeLine key={stroke.id} stroke={stroke} width={canvas.width} height={canvas.height} />)),
    ),
  );
});
export const SheetWord = memo(function SheetWord({ spot, text, above = false }: { spot: SheetSpot; text: string; above?: boolean }) {
  const { width: w, height: h, line } = spot;
  return pictureAt(1, [-w / 2, 0, w, h], T(0, above ? 24 + line * 0.52 : h - line * 0.36, text, "title", fitSize(text, "title", line * 0.56, w - 34), ink, "middle"));
});

/** Drawn from its point's end, in the paper. */
export const Pin = memo(function Pin({ id, k }: { id: string; k: number }) {
  const tones = personTones(id);
  return pictureAt(
    k,
    [-30, -46, 60, 100],
    P("M-2.5 20L0 46L2.5 20Z", STEEL, ink, 3),
    P("M-20 18C-20 8 -10 6 -9 0L-11 -20H11L9 0C10 6 20 8 20 18Z", tones.band, ink, HEAVY),
    P("M3 -18H8.5L6.6 0C7.6 7 17 9 17.4 15.6H8C8 6 2 2 3 -18Z", tones.edge),
    B(-16, -30, 32, 12, 5, tones.band, ink, HEAVY),
  );
});
/** Somebody's name on a plank of their colour, a little crooked. */
export const Plank = memo(function Plank({ id, text, width: w, height: h }: { id: string; text: string; width: number; height: number }) {
  const tones = personTones(id);
  const size = fitSize(text, "numeral", h * 0.74, w - 34);
  return picture(
    w,
    h,
    null,
    P(`M5 8L${f1(w - 6)} 4L${f1(w - 9)} ${f1(h - 6)}L3 ${f1(h - 4)}Z`, tones.band, ink, HEAVY),
    P(`M6 ${f1(h - 19)}L${f1(w - 10)} ${f1(h - 20)}L${f1(w - 11)} ${f1(h - 8.5)}L5.4 ${f1(h - 6.6)}Z`, tones.edge),
    T(w / 2, (h - 10) / 2 + size * 0.36, text, "numeral", size, ink, "middle"),
  );
});

// ---- a room: everybody has their own phone

/** The phone of whoever holds it is away: half a pencil. */
export const Stub = memo(function Stub({ id, length, thick, name }: { id: string; length: number; thick: number; name: string }) {
  const end = length * STUB;
  return picture(end + thick * 0.4, thick, null, shaft(personTones(id), thick, { x: cap(thick) - 2 }, { x: end, teeth: true }), rubber(thick), label(name, thick, stubRoom(length, thick)), splinters(end, thick, -1));
});

/** A strip of the pad with a few words above the big ones. */
export const WordStrip = memo(function WordStrip({ top, word, width: w, height: h, room }: { top: string; word: string; width: number; height: number; /** For the words. */ room: number }) {
  const small = Math.min(17, h * 0.23);
  const size = fitSize(word, "numeral", h * 0.48, room);
  return picture(w, h, null, B(7, 8, w - 8, h - 9, 4, SHADOW), B(2, 2, w - 8, h - 9, 4, SHEET, ink, 4), T(16, h * 0.07 + small, top, "bold", small, "#4C5552"), T(16, h * 0.57 + size * 0.355, word, "numeral", size, ink));
});

const SEPARATORS = " '’-.,&/";
/** One dash for each letter to find, and the letters given away. */
export const Letters = memo(function Letters({ mask, width: w, height: h }: { mask: readonly string[]; width: number; height: number }) {
  const each = Math.min(h * 0.62, (w - 8) / Math.max(1, mask.length), 34);
  const size = each * 1.22;
  const from = (w - each * mask.length) / 2;
  const y = h * 0.5 + size * 0.36;
  return picture(
    w,
    h,
    null,
    ...mask.map((char, i) => {
      const x = from + i * each;
      if (char === " ") return null;
      const dash = !SEPARATORS.includes(char) ? B(x + each * 0.09, y + 3, each * 0.82, 4.5, 2, cream) : null;
      return all(dash, char === "_" ? null : T(x + each / 2, y - 2, char, "numeral", size, cream, "middle"));
    }),
  );
});

/** Stamped across the sheet, for a moment. */
export const Stamp = memo(function Stamp({ text, width }: { text: string; width: number }) {
  const size = fitSize(text, "numeral", 56, width - 44);
  const w = textWidth(text, "numeral", size) + 44;
  const h = size * 1.4;
  return pictureAt(1, [-w / 2, -h / 2, w, h], B(-w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5, 8, paint.amber, ink, HEAVY), T(0, size * 0.355, text, "numeral", size, ink, "middle"));
});

/** It comes from outside the screen: no rubber. Place and name on the wood, the points after its point. */
export const ScorePencil = memo(function ScorePencil({ id, name, place, score, row, names }: { id: string; name: string; place: number; score: number; row: ScoreRow; names: number }) {
  const { length, thick: t, name: size } = row;
  const end = length - tip(t);
  const middle = (at: number) => t * 0.46 + at * 0.355;
  const digits = t * 0.66;
  return picture(
    length + textWidth(String(score), "numeral", digits) + t * 0.4,
    t,
    null,
    shaft(personTones(id), t, { x: -4 }, { x: end + 2 }),
    G(`translate(${f1(end)} 0)`, point(t)),
    T(14, middle(t * 0.6), String(place), "numeral", t * 0.6),
    T(names, middle(size), name, "numeral", size),
    T(length + t * 0.14, t * 0.5 + digits * 0.355, String(score), "numeral", digits, cream),
  );
});

/** While no room is open, somebody has already drawn on the page. */
const DOODLE: readonly (readonly [colour: string, points: string])[] = [
  [ink, "72 176 76 140 81 104 85 70"], [ink, "129 177 124 142 119 104 115 71"], [ink, "78 71 100 69 123 70"], [ink, "86 70 85 50 87 44"], [ink, "114 69 115 52 113 44"],
  [ink, "80 45 91 32 101 20 111 33 121 45 100 44 80 45"], [ink, "94 177 94 164 99 159 105 164 105 177"],
  ["#C2412E", "80 106 92 108 106 107 119 105"], ["#C2412E", "80 111 95 114 119 111"], ["#C2412E", "79 117 96 119 120 116"], ["#C2412E", "76 142 92 145 110 144 124 141"], ["#C2412E", "76 148 92 151 125 148"],
  ["#B57A0F", "122 54 146 46 178 36"], ["#B57A0F", "122 58 150 60 184 62"], ["#B57A0F", "78 55 54 47 24 38"], ["#B57A0F", "78 59 50 61 18 65"],
  ["#2F6F8F", "8 182 20 176 32 183 46 177 60 184 74 178 90 184 106 178 122 185 138 178 154 184 170 177 190 183"],
];
const doodle: readonly Stroke[] = DOODLE.map(([colour, points], i) => {
  const at = points.split(" ").map((n) => Number(n) / 200);
  return { id: String(i), colour, width: 0.018, points: at.filter((_, j) => j % 2 === 0).map((x, j) => ({ x, y: at[2 * j + 1]! })) };
});
export const Doodle = memo(function Doodle({ size }: { size: number }) {
  return <Drawn strokes={doodle} width={size} height={size} />;
});

// ---- the tools

export const UndoMark = memo(function UndoMark({ size, colour = cream }: { size: number; colour?: string }) {
  return picture(size, size, [0, 0, 28, 28], P("M6 11H17C22 11 23.5 15 23.5 17.5S21 23.5 17 23.5H12M11 5L5 11L11 17", null, colour, 3.2));
});
export const WipeMark = memo(function WipeMark({ size, colour = cream, ground }: { size: number; colour?: string; ground: string }) {
  return picture(size, size, [0, 0, 28, 28], P("M4 17L14.5 5.5Q16 4 17.6 5.4L23 10.4Q24.5 12 23 13.6L14.5 22.5H9Z", colour), P("M9.6 11L18.6 19", null, ground, 2.6), P("M4 24.5H24", null, colour, 3));
});
export const Blot = memo(function Blot({ size, colour, on }: { size: number; colour: string; on: boolean }) {
  const r = size / 2;
  return picture(size, size, null, C(r, r, r - 1, on ? cream : colour === ink ? "#7E8C86" : ink), C(r, r, on ? r - 5 : r - 3, colour, on ? ink : undefined, 2.5));
});

/** A pencil each, the first one broken. The number is written beside it. */
export const PENCIL_ON_SHELF: ShelfObject = {
  wide: 1.04,
  tall: 0.27,
  draw: ({ name, count, tones, hot, unit }) => {
    const thick = unit * 0.2;
    const size = thick * 0.94;
    const room = textWidth(count, "numeral", size) + thick * 0.34;
    const length = unit - room;
    const foot = -thick - 1;
    const number = T(unit / 2, -thick * 0.5 + size * 0.355, count, "numeral", size, cream, "end");
    const end = length - tip(thick);
    const box = [-unit / 2 - 2, -unit * 0.34, unit + 8, unit * 0.36] as const;
    if (!hot) return pictureAt(1, box, G(`translate(${f1(-unit / 2)} ${f1(foot)})`, shaft(tones, thick, { x: cap(thick) - 2 }, { x: end + 2 }), rubber(thick), label(name, thick, end - cap(thick) - thick * 0.62), G(`translate(${f1(end)} 0)`, point(thick))), number);
    const at = end - thick * 0.42;
    return pictureAt(
      1,
      box,
      G(
        `translate(${f1(-unit / 2)} ${f1(foot)})`,
        shaft(tones, thick, { x: cap(thick) - 2 }, { x: at, teeth: true }),
        rubber(thick),
        label(name, thick, at - cap(thick) - thick * 0.56),
        splinters(at, thick, -1),
        G(`translate(${f1(thick * 0.1)} ${f1(-thick * 0.1)}) rotate(-13 ${f1(at)} ${f1(thick * 0.9)})`, shaft(tones, thick, { x: at, teeth: true }, { x: end + 2 }), splinters(at, thick, 1), G(`translate(${f1(end)} 0)`, point(thick))),
      ),
      number,
    );
  },
};
