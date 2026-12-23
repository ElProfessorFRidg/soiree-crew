import { memo, type ReactElement } from "react";
import type { TruthDareKind } from "@crew/games";
import { paint, personTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { f1, polyline } from "../shapes";
import { cardIn, POST, type DoorsLayout } from "./layout";
import type { Side } from "./steps";
import type { Shard } from "./steps";

const { ink, cream, amber, red } = paint;
const BONE = "#EFE6D0";
const BONE_DARK = "#C6B793";
export const DARK = "#161C1B";
export const LIGHT = "#F6D27A";
const WOOD = "#B4622F";
const WOOD_DARK = "#8A431C";
/** Face, shade, light. */
export const LEAF = { truth: { a: "#2F7FC1", b: "#1D568A", c: "#6AAFE0" }, dare: { a: "#D9482F", b: "#96301D", c: "#F0806A" } } as const;

/** Where the lock or the wheel is on a door. */
export const handleAt = (width: number, height: number) => ({ x: width / 2 - 1, y: height * 0.55 });

/** A door without its lock: painted wood for the truth, an iron one with its rivets for the dare. */
export const Leaf = memo(function Leaf({ kind, word, width: w, height: h, k }: { kind: TruthDareKind; word: string; width: number; height: number; k: number }) {
  const { a, b, c } = LEAF[kind];
  const truth = kind === "truth";
  const plate = { x: 13, y: h * 0.07, height: h * 0.19 };
  const room = w - 2 * plate.x - 2;
  const size = fitSize(word, "numeral", Math.min(plate.height * 0.84, 74 * Math.max(1, k)), room - 10);
  const label = all(B(plate.x, plate.y, room, plate.height, 5, b, ink, 3), T(plate.x + room / 2, plate.y + plate.height / 2 + size * 0.36, word, "numeral", size, cream, "middle"));
  if (truth)
    return picture(w, h, null, B(1.75, 1.75, w - 3.5, h - 3.5, 4, a, ink), B(w - 11, 3.5, 7.5, h - 7, 2, b), B(3.5, 3.5, 6, h - 7, 2, c), label, B(20, h * 0.83, w - 42, h * 0.1, 5, b, ink, 3));
  // None behind the plate with the word.
  const rivets = [0, 2, 3, 4, 5, 6].map((i) => 16 + (i * (h - 32)) / 6);
  return picture(
    w,
    h,
    null,
    B(1.75, 1.75, w - 3.5, h - 3.5, 15, a, ink),
    P(`M${f1(w - 16)} 3.5Q${f1(w - 3.5)} 3.5 ${f1(w - 3.5)} 16V${f1(h - 16)}Q${f1(w - 3.5)} ${f1(h - 3.5)} ${f1(w - 16)} ${f1(h - 3.5)}H${f1(w - 24)}Q${f1(w - 11)} ${f1(h - 3.5)} ${f1(w - 11)} ${f1(h - 16)}V16Q${f1(w - 11)} 3.5 ${f1(w - 24)} 3.5Z`, b),
    P(`M9 18V${f1(h - 18)}`, null, c, 6),
    label,
    P(rivets.map((y) => `M15 ${f1(y)}h.01M${f1(w - 18)} ${f1(y)}h.01`).join(""), null, ink, 8),
    B(24, h * 0.85, w - 50, h * 0.07, 5, b, ink, 3),
  );
});

/** The other face, for a door open past its edge. */
export const Back = memo(function Back({ kind, width: w, height: h }: { kind: TruthDareKind; width: number; height: number }) {
  return picture(w, h, null, B(1.75, 1.75, w - 3.5, h - 3.5, 4, LEAF[kind].b, ink), B(14, h * 0.07, w - 28, h * 0.34, 5, null, ink, 3), B(14, h * 0.47, w - 28, h * 0.44, 5, null, ink, 3));
});

const lockPlate = (): ReactElement =>
  all(
    P("M0 -94C44 -94 58 -62 58 -30C58 -6 46 6 46 26L52 88H-52L-46 26C-46 6 -58 -6 -58 -30C-58 -62 -44 -94 0 -94Z", BONE, ink),
    P("M30 -84C50 -74 58 -54 58 -30C58 -6 46 6 46 26L52 88H36L32 26C32 4 44 -8 44 -34C44 -56 40 -72 30 -84Z", BONE_DARK),
    C(0, -76, 4.5, ink),
    C(0, 74, 4.5, ink),
  );
const lockHole = (): ReactElement => P("M0 -28A28 28 0 0 1 15 23L24 82H-24L-15 23A28 28 0 0 1 0 -28Z", ink);
const wheel = (): ReactElement =>
  all(
    C(3, 5, 62, ink),
    C(0, 0, 60, null, ink, 25),
    C(0, 0, 60, null, BONE, 18),
    P("M52 -30A60 60 0 0 1 -30 52", null, BONE_DARK, 6),
    ...[0, 120, 240].map((a) => G(`rotate(${a})`, P("M0 0V-56", null, ink, 21), P("M0 0V-54", null, BONE, 14))),
    C(0, 0, 19, amber, ink),
    C(0, 0, 6, ink),
  );
/** What does not turn, then what does, around the middle of the hole. */
export const Plate = memo(function Plate({ k }: { k: number }) {
  return pictureAt(k, [-64, -100, 128, 196], lockPlate());
});
export const Turning = memo(function Turning({ kind, k }: { kind: TruthDareKind; k: number }) {
  return kind === "truth" ? pictureAt(k, [-30, -34, 60, 120], lockHole()) : pictureAt(k * 0.98, [-78, -78, 156, 160], wheel());
});

/** The two holes in the wall, and what shows through them. */
export const Openings = memo(function Openings({ layout, fill, width, base }: { layout: DoorsLayout; fill: readonly [string, string]; width: number; base: number }) {
  const { door } = layout;
  return picture(width, base, null, ...([0, 1] as const).map((i) => B(door.x[i] - 1, door.y - 12, door.width + 2, door.height + 14, 0, fill[i])));
});

export const Posts = memo(function Posts({ layout, width, base }: { layout: DoorsLayout; width: number; base: number }) {
  const { door, x, sill } = layout;
  const top = door.y - 26;
  const post = (left: number) => all(B(left, top, POST, base - top, 2, BONE, ink), B(left + POST - 6, top + 2, 4.2, base - top - 4, 1, BONE_DARK));
  return picture(width, base + 10, null, post(door.x[0] - POST), post(door.x[1] - POST), post(door.x[1] + door.width), B(x, base - sill, layout.width, sill + 8, 3, BONE, ink), B(x + 2, base - sill + 7, layout.width - 4, 4, 1, BONE_DARK));
});

export const Sign = memo(function Sign({ id, name, width, height }: { id: string; name: string; width: number; height: number }) {
  const { band, edge } = personTones(id);
  const size = fitSize(name, "numeral", height * 0.8, width - 56);
  return pictureAt(1, [-width / 2, -height / 2, width, height], B(-width / 2 + 1.75, -height / 2 + 1.75, width - 3.5, height - 3.5, 7, edge, ink), B(-width / 2 + 3.5, -height / 2 + 3.5, width - 7, height - 15, 5, band), C(-width / 2 + 14, -height / 2 + 14, 2.8, ink), C(width / 2 - 14, -height / 2 + 14, 2.8, ink), T(0, -4 + size * 0.36, name, "numeral", size, ink, "middle"));
});

/** What stays of the broken door in its frame. */
export const Remains = memo(function Remains({ side, width: w, height: h }: { side: Side; width: number; height: number }) {
  const { a } = LEAF[side ? "dare" : "truth"];
  const s = h / 450;
  const left = all(P(`M0 0H${f1(w * 0.5)}L${f1(w * 0.34)} ${f1(26 * s)}L${f1(w * 0.2)} ${f1(14 * s)}L22 ${f1(60 * s)}L30 ${f1(110 * s)}L10 ${f1(150 * s)}L16 ${f1(210 * s)}L0 ${f1(240 * s)}Z`, a, ink), P(`M0 ${f1(h)}V${f1(h * 0.66)}L18 ${f1(h * 0.72)}L14 ${f1(h * 0.82)}L40 ${f1(h * 0.9)}L34 ${f1(h)}Z`, a, ink));
  return picture(w, h, null, side ? G(`translate(${f1(w)} 0) scale(-1 1)`, left) : left);
});

export const Cracks = memo(function Cracks({ shards, width: w, height: h }: { shards: readonly Shard[]; width: number; height: number }) {
  return picture(w, h, null, P(shards.map((s) => polyline(s.points.map(([x, y]) => [x * w, y * h] as const), true)).join(""), null, ink, 4));
});

/** One piece of it, around its own middle. */
export const Chip = memo(function Chip({ shard, kind, width: w, height: h, dark }: { shard: Shard; kind: TruthDareKind; width: number; height: number; dark: boolean }) {
  const points = shard.points.map(([x, y]) => [x * w, y * h] as const);
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const { a, b, c } = LEAF[kind];
  const around = points.map(([x, y]) => [x - cx, y - cy] as const);
  const lit = [around[0]!, around[1]!].map(([x, y]) => [x * 0.78, y * 0.78] as const);
  return pictureAt(1, [-w, -h / 2, 2 * w, h], P(polyline(around, true), dark ? b : a, ink), P(polyline(lit), null, dark ? a : c, 5));
});
export const chipAt = (shard: Shard, w: number, h: number) => ({ x: (shard.points.reduce((sum, p) => sum + p[0], 0) / shard.points.length) * w, y: (shard.points.reduce((sum, p) => sum + p[1], 0) / shard.points.length) * h });

/** A small heap on the sill, on the side of the door that broke. */
export const Rubble = memo(function Rubble({ side, k }: { side: Side; k: number }) {
  const { a, b } = LEAF[side ? "dare" : "truth"];
  const way = side ? -1 : 1;
  const bit = (x: number, turn: number, d: string, fill: string) => G(`translate(${way * x} 0) rotate(${way * turn})`, P(d, fill, ink));
  return pictureAt(Math.min(1.5, Math.max(0.7, k)), [-170, -70, 340, 76], bit(24, 4, "M-34 0L-28 -44L4 -58L30 -38L36 0Z", a), bit(84, -8, "M-28 2L-20 -28L16 -34L32 4Z", b), bit(130, 6, "M-20 0L-8 -20L18 -15L20 0Z", a));
});

/** The card: whose door it came out of, then what it asks. */
export const Paper = memo(function Paper({ kind, word, text, box }: { kind: TruthDareKind; word: string; text: string; box: DoorsLayout["paper"] }) {
  const { width, height, band } = box;
  const { words, top } = cardIn(box, text);
  const { a, b } = LEAF[kind];
  const size = fitSize(word, "numeral", band * 0.78, width - 40);
  return picture(
    width + 8,
    height + 10,
    null,
    B(8, 11, width - 4, height - 4, 8, "rgba(15,20,19,.34)"),
    B(1.75, 1.75, width - 3.5, height - 3.5, 8, cream, ink),
    P(`M1.75 ${f1(band)}V9.75Q1.75 1.75 9.75 1.75H${f1(width - 9.75)}Q${f1(width - 1.75)} 1.75 ${f1(width - 1.75)} 9.75V${f1(band)}Z`, a, ink),
    B(3.5, band - 8, width - 7, 6, 0, b),
    T(width / 2, (band - 6) / 2 + size * 0.38, word, "numeral", size, cream, "middle"),
    ...words.lines.map((line, i) => T(20, top + words.size * 0.84 + i * words.pitch, line, "title", words.size, ink)),
  );
});

/** Boards nailed over both doors: two rough ones, then the one that says it. */
export const Plank = memo(function Plank({ i, width: w, height: h, word }: { i: number; width: number; height: number; word: string }) {
  const last = i === 2;
  const x = -w / 2;
  const y = -h / 2;
  const nail = (px: number, py: number) => all(C(px, py, 5, "#26312F", ink, 2.5), C(px - 1.4, py - 1.6, 1.5, cream));
  const shape = `M${f1(x + 4)} ${f1(y + 2)}L${f1(-x - 8)} ${f1(y)}L${f1(-x - 1)} ${f1(y + h * 0.3)}L${f1(-x - 9)} ${f1(y + h * 0.56)}L${f1(-x)} ${f1(-y)}L${f1(x + 2)} ${f1(-y - 1)}L${f1(x + 9)} ${f1(y + h * 0.62)}L${f1(x)} ${f1(y + h * 0.34)}Z`;
  const size = last ? fitSize(word, "numeral", h * 0.84, w - 96) : 0;
  return pictureAt(
    1,
    [x - 4, y - 4, w + 8, h + 12],
    G("translate(3 7)", P(shape, "rgba(15,20,19,.4)")),
    P(shape, last ? BONE : WOOD, ink),
    P(`M${f1(x + 12)} ${f1(-y - 5)}H${f1(-x - 10)}`, null, last ? BONE_DARK : WOOD_DARK, 6),
    last ? T(0, size * 0.35, word, "numeral", size, red, "middle") : P(`M${f1(x + 46)} ${f1(y + h * 0.36)}H${f1(-x - 70)}M${f1(x + 90)} ${f1(y + h * 0.62)}H${f1(-x - 40)}`, null, WOOD_DARK, 3),
    ...[x + 24, -x - 24].map((px) => all(nail(px, y + h * 0.27), nail(px, y + h * 0.72))),
  );
});

/** A door each, broken for whoever refused the most. */
export const DOOR_FRAME_ON_SHELF: ShelfObject = {
  wide: 1.02,
  tall: 1.36,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = (unit / 100) * 0.56;
    const size = Math.max(13 / k, fitSize(name, "numeral", 48, 148));
    const { a, b, c } = LEAF.truth;
    const d = LEAF.dare;
    const digits = fitSize(count, "numeral", 84, 96);
    return pictureAt(
      k,
      [-90, -240, 180, 246],
      B(-78, -196, 156, 194, 3, BONE, ink),
      hot
        ? all(B(-62, -182, 124, 178, 2, DARK, ink), P("M-60 -180H4L-8 -162L-26 -170L-46 -140L-38 -106L-60 -90Z", d.a, ink, 3), P("M60 -4V-66L42 -54L48 -32L22 -20L28 -4Z", d.a, ink, 3), P("M-86 0L-78 -28L-54 -34L-40 0Z", d.a, ink, 3), P("M-44 0L-34 -16L-14 -14L-8 0Z", d.b, ink, 3))
        : all(B(-62, -182, 124, 178, 2, a, ink), B(-60, -180, 5, 174, 1, c), B(53, -180, 7, 174, 1, b), B(-44, -46, 86, 26, 3, b, ink, 3)),
      T(0, -78, count, "numeral", digits, cream, "middle"),
      B(-87, -236, 174, 54, 6, tones.edge, ink),
      B(-85, -234, 170, 42, 4, tones.band),
      T(0, -213 + size * 0.36, name, "numeral", size, ink, "middle"),
    );
  },
};
