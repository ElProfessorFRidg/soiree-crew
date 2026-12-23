import { memo } from "react";
import { bigWords } from "../bigWords";
import { paint, personTones, type PersonTones } from "../colours";
import { all, B, C, G, OUT, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { f1 } from "../shapes";
import { boxBand, FEET, type SafeSize } from "./layout";

const { ink, cream, amber } = paint;
const FOOT = "#26312F";
const DIM = "#4C5552";

/** Brass, or cream on somebody who is amber already. */
const brass = (tones: PersonTones): readonly [string, string] => (tones.band.toUpperCase() === "#F4B33D" ? [cream, paint.creamShade] : [amber, "#C98A1C"]);

/** The safe without its door: feet, body, name, and an empty hole in perspective. */
export const Body = memo(function Body({ id, name, size }: { id: string; name: string; size: SafeSize }) {
  const { width: w, height: h, k, band, hole } = size;
  const tones = personTones(id);
  const [metal] = brass(tones);
  const s = OUT / 2;
  const r = 26 * k;
  const { x, y, width: ow, height: oh } = hole;
  const [ix, it, ib] = [ow * 0.1, oh * 0.08, oh * 0.13];
  const letters = fitSize(name, "numeral", band.height * 0.92, band.width - 24 * k);
  const back = { left: x + ix, right: x + ow - ix, top: y + it, bottom: y + oh - ib };
  return picture(
    w,
    h + FEET * k,
    null,
    ...[0.1, 0.72].map((at) => B(w * at, h - 10 * k, w * 0.18, 28 * k, 5 * k, FOOT, ink)),
    B(s, s, w - OUT, h - OUT, r, tones.edge, ink),
    // The side away from the light.
    P(`M${f1(w - 18 * k)} ${OUT}H${f1(w - r)}Q${f1(w - OUT)} ${OUT} ${f1(w - OUT)} ${f1(r)}V${f1(h - r)}Q${f1(w - OUT)} ${f1(h - OUT)} ${f1(w - r)} ${f1(h - OUT)}H${f1(r)}Q${OUT} ${f1(h - OUT)} ${OUT} ${f1(h - r)}V${f1(h - 18 * k)}H${f1(w - 18 * k)}Z`, tones.floor),
    B(band.x, band.y, band.width, band.height, 11 * k, tones.band, ink),
    T(w / 2, band.y + band.height / 2 + letters * 0.355, name, "numeral", letters, ink, "middle"),
    B(x, y, ow, oh, 9 * k, tones.dock, ink),
    P(`M${f1(x + s)} ${f1(y + oh - s)}L${f1(back.left)} ${f1(back.bottom)}H${f1(back.right)}L${f1(x + ow - s)} ${f1(y + oh - s)}Z`, tones.wall),
    P(`M${f1(x + s)} ${f1(y + s)}L${f1(back.left)} ${f1(back.top)}V${f1(back.bottom)}L${f1(x + s)} ${f1(y + oh - s)}Z`, tones.deep),
    B(x, y, ow, oh, 9 * k, null, ink),
    ...[0.14, 0.7].map((at) => B(x - 13 * k, y + oh * at, 14 * k, oh * 0.16, 4 * k, metal, ink, 3)),
  );
});

/** The front of a door, its wheel and dial apart. */
export const DoorFace = memo(function DoorFace({ id, width: w, height: h, k }: { id: string; width: number; height: number; k: number }) {
  const { band, edge } = personTones(id);
  const s = OUT / 2;
  return picture(
    w,
    h,
    null,
    B(s, s, w - OUT, h - OUT, 10 * k, edge, ink),
    B(OUT, OUT, w - 2 * OUT, h - 2 * OUT - 7 * k, 8 * k, band),
    B(s + 12 * k, s + 12 * k, w - OUT - 24 * k, h - OUT - 31 * k, 6 * k, null, edge, 4 * k),
  );
});

export const DoorBack = memo(function DoorBack({ id, width: w, height: h, k }: { id: string; width: number; height: number; k: number }) {
  const tones = personTones(id);
  const [metal] = brass(tones);
  const s = OUT / 2;
  return picture(w, h, null, B(s, s, w - OUT, h - OUT, 10 * k, tones.edge, ink), B(w * 0.16, h * 0.12, w * 0.68, h * 0.76, 8 * k, tones.wall, ink, 3), ...[0.2, 0.44, 0.68].map((at) => B(w - 26 * k, h * at, 26 * k, h * 0.1, 3, metal, ink, 3)));
});

/** Ring, five arms with a knob, a hub, around 0. */
function wheel(tones: PersonTones, r: number) {
  const [metal, dark] = brass(tones);
  const o = Math.max(2.2, Math.min(OUT, r * 0.055));
  return all(
    C(0, 0, r * 0.62, null, ink, r * 0.26),
    C(0, 0, r * 0.62, null, dark, r * 0.26 - o * 2),
    ...[0, 72, 144, 216, 288].map((a) => G(`rotate(${a})`, B(-r * 0.1, -r * 0.86, r * 0.2, r * 0.8, 0, metal, ink, o), C(0, -r * 0.86, r * 0.17, metal, ink, o))),
    C(0, 0, r * 0.26, metal, ink, o),
    C(-r * 0.05, -r * 0.05, r * 0.1, cream),
  );
}
export const Wheel = memo(function Wheel({ id, r }: { id: string; r: number }) {
  return pictureAt(1, [-r * 1.08, -r * 1.08, r * 2.16, r * 2.16], wheel(personTones(id), r));
});

const ticks = (count: number, r: number, far: number, one: number, strong: number) =>
  Array.from({ length: count }, (_, i) => G(`rotate(${(i * 360) / count})`, B(i % 5 ? -one / 2 : -strong / 2, -r * far, i % 5 ? one : strong, r * (i % 5 ? 0.07 : 0.14), 0, ink)));

/** The small dial over the wheel: the same one as the clock of the talk. */
export const SmallDial = memo(function SmallDial({ id, r }: { id: string; r: number }) {
  const [metal] = brass(personTones(id));
  return pictureAt(1, [-r - 2, -r - 2, 2 * r + 4, 2 * r + 4], C(0, 0, r - 1.5, cream, ink, 3), ...ticks(20, r, 0.88, 1.6, 2.6), C(0, 0, r * 0.44, metal, ink, 3), B(-1.6, -r * 0.4, 3.2, r * 0.34, 1, ink));
});

/** Three lines on the same paper for everybody: nothing tells one card from another across a table. */
export const Card = memo(function Card({ width: w, height: h, top, word, foot }: { width: number; height: number; top: string; word: string; foot?: string }) {
  const small = Math.min(19, h * 0.14);
  const roomAt = small * 1.75;
  const under = foot ? small * 2 : small * 0.5;
  const words = bigWords(word, w - 34, h - 9 - roomAt - under, 72, 2);
  const tall = words.pitch * words.lines.length;
  const from = roomAt + (h - 9 - roomAt - under - tall) / 2;
  const x = (w - 5) / 2;
  return picture(
    w,
    h,
    null,
    B(6, 7, w - 8, h - 8, 5, ink),
    B(1.75, 1.75, w - 8, h - 9, 5, cream, ink),
    T(x, small * 1.45, top, "bold", fitSize(top, "bold", small, w - 30), DIM, "middle"),
    ...words.lines.map((line, i) => T(x, from + words.size * 0.82 + i * words.pitch, line, "numeral", words.size, ink, "middle")),
    foot ? T(x, h - 9 - small * 0.75, foot, "bold", fitSize(foot, "bold", small, w - 26), ink, "middle") : null,
  );
});

const wing = (side: 1 | -1) => all(P(`M0 0C${side * 8} -22 ${side * 34} -30 ${side * 40} -16C${side * 44} -4 ${side * 26} 4 ${side * 16} 5C${side * 30} 8 ${side * 28} 24 ${side * 16} 23C${side * 8} 22 ${side * 2} 12 0 4Z`, cream, ink, 3), C(side * 25, -12, 4.5, paint.coral, ink, 2.2));
/** What lives in an empty safe. */
export const Wings = memo(function Wings({ k }: { k: number }) {
  return pictureAt(k, [-46, -34, 92, 66], wing(-1), wing(1));
});
export const Insect = memo(function Insect({ k }: { k: number }) {
  return pictureAt(k, [-14, -24, 28, 46], P("M-2 -8L-9 -19M2 -8L9 -19", null, ink, 2.6), B(-3.5, -8, 7, 26, 3.5, "#6B4A2C", ink, 2.6));
});

/** A box of the wall: a name, and its hole. */
export const BoxBody = memo(function BoxBody({ id, name, width: w, height: h, size, empty }: { id: string; name: string; width: number; height: number; size: number; empty: boolean }) {
  const tones = personTones(id);
  const band = boxBand(h);
  return picture(w, h, null, B(1.5, 1.5, w - 3, h - 3, 8, tones.edge, ink, 3), B(1.5, 1.5, w - 3, band, 8, tones.band, ink, 3), T(w / 2, 1.5 + band / 2 + size * 0.355, name, "numeral", size, ink, "middle"), B(8, band + 6, w - 16, h - band - 14, 4, empty ? paint.vermilion : tones.dock, ink, 3));
});
export const boxDoor = (w: number, h: number) => ({ x: 8, y: boxBand(h) + 6, width: w - 16, height: h - boxBand(h) - 14 });
export const BoxDoor = memo(function BoxDoor({ id, width: w, height: h }: { id: string; width: number; height: number }) {
  const tones = personTones(id);
  return picture(w, h, null, B(1.5, 1.5, w - 3, h - 3, 4, tones.band, ink, 3), h > 40 ? B(7, 7, w - 14, h - 14, 3, null, tones.edge, 3) : null, G(`translate(${f1(w / 2)} ${f1(h / 2)})`, wheel(tones, Math.min(h * 0.4, w * 0.24, 40))));
});
/** The word, on the paper of a box. */
export const BoxCard = memo(function BoxCard({ word, width: w, height: h }: { word: string; width: number; height: number }) {
  const words = bigWords(word, w - 12, h - 8, 40, 2);
  const from = (h - words.pitch * words.lines.length) / 2;
  return picture(w, h, null, B(1.5, 1.5, w - 3, h - 3, 3, cream, ink, 3), ...words.lines.map((line, i) => T(w / 2, from + words.size * 0.82 + i * words.pitch, line, "numeral", words.size, ink, "middle")));
});

/** The steel the boxes are in. */
export const Steel = memo(function Steel({ width, height, colour }: { width: number; height: number; colour: string }) {
  return picture(width, height, null, B(1.75, 1.75, width - 3.5, height - 3.5, 14, colour, ink));
});

/** The ring of the big dial: sixty marks, one per second. */
export const Ring = memo(function Ring({ r, rim, mark }: { r: number; rim: string; mark: string }) {
  return pictureAt(1, [-r, -r, 2 * r, 2 * r], C(0, 0, r - 2, rim, ink), ...Array.from({ length: 30 }, (_, i) => G(`rotate(${i * 12 + 6})`, B(-r * 0.018, -r * 0.955, r * 0.036, r * 0.09, 2, mark))), C(0, 0, r * 0.82, cream, ink), ...ticks(60, r, 0.79, r * 0.016, r * 0.032));
});
/** What is left of the talk, around the hub. `share` is 1 at the start. */
export const Hub = memo(function Hub({ r, share, text, colour }: { r: number; share: number; text: string | null; colour: string }) {
  const at = r * 0.655;
  const angle = Math.min(0.9999, share) * 2 * Math.PI;
  const [x, y] = [Math.sin(angle) * at, -Math.cos(angle) * at];
  const size = text ? Math.min(r * 0.86, fitSize("000", "numeral", r, r * 1.02)) : 0;
  return pictureAt(
    1,
    [-r, -r, 2 * r, 2 * r],
    text && share > 0 ? P(`M0 ${f1(-at)}A${f1(at)} ${f1(at)} 0 ${angle > Math.PI ? 1 : 0} 1 ${f1(x)} ${f1(y)}`, null, paint.vermilion, r * 0.075) : null,
    C(0, 0, r * 0.6, colour, ink),
    text ? T(0, size * 0.355, text, "numeral", size, cream, "middle") : all(C(0, -r * 0.12, r * 0.16, cream), P(`M${f1(-r * 0.07)} 0H${f1(r * 0.07)}L${f1(r * 0.14)} ${f1(r * 0.3)}H${f1(-r * 0.14)}Z`, cream)),
  );
});
export const Needle = memo(function Needle({ k }: { k: number }) {
  return pictureAt(k, [-24, -6, 48, 46], P("M-19 -2H19L0 34Z", paint.vermilion, ink));
});

/** A small safe with a number on its door. The one who took the most has the door open. */
export const SAFE_ON_SHELF: ShelfObject = {
  wide: 1.06,
  tall: 1,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = unit / 100;
    const size = Math.max(13 / k, fitSize(name, "numeral", 34, 88));
    const digits = fitSize(count, "numeral", hot ? 46 : 40, hot ? 58 : 34);
    return pictureAt(
      k,
      [-53, -100, 106, 102],
      ...[-38, 20].map((x) => B(x, -9, 18, 9, 2, FOOT, ink, 2.6)),
      B(-50, -98, 100, 91, 8, tones.edge, ink, 2.6),
      B(-50, -98, 100, 37, 8, tones.band, ink, 2.6),
      T(0, -79.5 + size * 0.355, name, "numeral", size, ink, "middle"),
      hot
        ? all(B(-28, -57, 70, 44, 3, tones.dock, ink, 2.6), P("M-28 -57L-52 -63V-6L-28 -13Z", tones.band, ink, 2.6), P("M-33 -52L-46 -55V-15L-33 -19Z", null, tones.edge, 2), T(7, -35 + digits * 0.355, count, "numeral", digits, cream, "middle"))
        : all(B(-42, -57, 84, 44, 3, tones.band, ink, 2.6), T(-17, -35 + digits * 0.355, count, "numeral", digits, ink, "middle"), G("translate(21 -35)", wheel(tones, 16))),
    );
  },
};
