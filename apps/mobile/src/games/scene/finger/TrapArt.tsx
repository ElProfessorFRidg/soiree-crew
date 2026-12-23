import { memo, type ReactElement } from "react";
import { paint, personTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import { fitSize, textWidth } from "../metrics";
import { f1, seeded } from "../shapes";
import type { ShelfObject } from "../EndShelf";
import { TRAP } from "./layout";

const { ink, cream, amber } = paint;
const WOOD = { face: "#D9A06A", shade: "#A86E3E" };
const SPENT = { face: "#7E4634", shade: "#552B1F" };
const CHEESE = "#FFD75E";
const CHEESE_SHADE = "#D99A22";
const STEEL = "#D5DCD9";
const STEEL_SHADE = "#8D9995";
const BOX = [-70, -112, 150, 196] as const;

/** Its number while nobody knows whose it is, then a name in its own colour. */
export const Board = memo(function Board({ k, label, person = null, spent = false }: { k: number; label: string; person?: string | null; spent?: boolean }) {
  const tones = person ? personTones(person) : null;
  const face = tones ? tones.band : spent ? SPENT.face : WOOD.face;
  const shade = tones ? tones.edge : spent ? SPENT.shade : WOOD.shade;
  const size = person ? fitSize(label, "numeral", 44, 100) : 58;
  return pictureAt(
    k,
    BOX,
    B(-50, -92, 116, 172, 11, "rgba(15,20,19,0.32)"),
    B(-58, -104, 116, 172, 11, shade, ink, 5),
    P("M-55.500 -94Q-55.500 -101.500 -48 -101.500H48Q55.500 -101.500 55.500 -94V54Q55.500 58 48 58H-48Q-55.500 58 -55.500 54Z", face),
    tones ? null : P("M-52 -72Q-20 -80 0 -72T52 -76M-52 44Q-24 36 4 44T52 40", null, shade, 3),
    C(-48, 50, 4, ink),
    C(48, 50, 4, ink),
    T(0, -70 + size * 0.36, label, "numeral", size, spent ? "#C79A86" : ink, "middle"),
  );
});

const WEDGE = "M-37 20L-30 -20Q0 -34 33 -14L38 20Q0 32 -37 20Z";
const cheese = all(P(WEDGE, CHEESE, ink, 4.5), P("M-35 8Q0 20 37 8L38 20Q0 32 -37 20Z", CHEESE_SHADE), P(WEDGE, null, ink, 4.5), C(-17, -8, 6, CHEESE_SHADE, ink, 3), C(17, -13, 4.5, CHEESE_SHADE, ink, 3), C(22, 6, 5, CHEESE_SHADE, ink, 3), C(-4, 4, 3.5, CHEESE_SHADE, ink, 3));
export const Cheese = memo(function Cheese({ k }: { k: number }) {
  return pictureAt(k, [-44, -38, 88, 70], cheese);
});

const BAR = `M-41 0V${-TRAP.reach}H41V0`;
/** The bar, from its hinge: pulled back over the number, or down on the cheese. */
export const Bar = memo(function Bar({ k }: { k: number }) {
  return pictureAt(k, [-52, -74, 104, 84], P(BAR, null, ink, 13), P(BAR, null, STEEL, 6.5));
});

const COIL = Array.from({ length: 7 }, (_, i) => `M${-32 + i * 9} -42L${-24 + i * 9} -26`).join("");
const coilArt = all(P("M-48 -34H48", null, ink, 12), P("M-48 -34H48", null, STEEL_SHADE, 5), P(COIL, null, ink, 10), P(COIL, null, "#E6EBE8", 5));
export const Spring = memo(function Spring({ k }: { k: number }) {
  return pictureAt(k, [-56, -50, 112, 32], coilArt);
});

/** Where the finger was, once it is gone. */
export const Ring = memo(function Ring({ k }: { k: number }) {
  return pictureAt(k, [-46, -46, 92, 92], C(0, 0, 37, null, ink, 13), C(0, 0, 37, null, cream, 6));
});

/** Scalloped, like the noise a trap makes in a comic. */
function puff(lobes: number, radius: number, size: number, seed: number): string {
  const next = seeded(seed);
  return Array.from({ length: lobes }, (_, i) => {
    const a = (i / lobes) * Math.PI * 2;
    const r = radius * (0.94 + next() * 0.12);
    const w = size * (0.86 + next() * 0.3);
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r * 1.12];
    return `M${f1(x - w)} ${f1(y)}A${f1(w)} ${f1(w)} 0 1 0 ${f1(x + w)} ${f1(y)}A${f1(w)} ${f1(w)} 0 1 0 ${f1(x - w)} ${f1(y)}Z`;
  }).join("");
}
const OUTER = puff(13, 128, 44, 5);
const INNER = puff(12, 98, 36, 9);
export const Snap = memo(function Snap({ k }: { k: number }) {
  const cloud = (d: string, fill: string, rx: number): ReactElement => all(P(d, fill, ink, 9), P(d, fill), C(0, 0, rx, fill));
  return pictureAt(k, [-184, -200, 368, 400], cloud(OUTER, amber, 128), cloud(INNER, cream, 98));
});

export const Crumb = memo(function Crumb({ k, n }: { k: number; n: number }) {
  return pictureAt(k, [-16, -16, 32, 32], P(["M-10 6L-4 -10L12 -4L8 10Z", "M-8 -8L10 -6L6 10L-10 6Z", "M-11 4L0 -11L11 6Z"][n % 3]!, CHEESE, ink, 4));
});

/** One each: still set with its cheese for whoever was never caught, shut for the others. */
export const TRAP_ON_SHELF: ShelfObject = {
  wide: 0.9,
  tall: 1.24,
  draw: ({ name, count, tones, hot, unit }) => {
    const q = (unit / 100) * 0.6;
    const size = Math.max(13 / q, fitSize(name, "numeral", 40, 130));
    const plate = Math.max(116, textWidth(name, "numeral", size) + 24);
    const caught = count !== "0";
    return pictureAt(
      q,
      [-Math.max(108, plate / 2 + 6), -204, Math.max(216, plate + 12), 210],
      hot ? G("translate(0 -100) scale(.62 .5)", P(OUTER, amber, ink, 9), P(OUTER, amber), C(0, 0, 128, amber)) : null,
      G(
        "translate(0 -72)",
        B(-58, -104, 116, 172, 11, tones.edge, ink, 5),
        P("M-55.500 -94Q-55.500 -101.500 -48 -101.500H48Q55.500 -101.500 55.500 -94V54Q55.500 58 48 58H-48Q-55.500 58 -55.500 54Z", tones.band),
        G(caught ? "translate(0 5) scale(1.1 .74)" : "", cheese),
        T(0, -70 + fitSize(count, "numeral", 58, 74) * 0.36, count, "numeral", fitSize(count, "numeral", 58, 74), ink, "middle"),
        G(`translate(0 ${TRAP.hinge}) scale(1 ${caught ? -1 : 1})`, P(BAR, null, ink, 13), P(BAR, null, STEEL, 6.5)),
        coilArt,
      ),
      B(-plate / 2, -44, plate, 42, 8, tones.band, ink, 5),
      T(0, -23 + size * 0.36, name, "numeral", size, ink, "middle"),
    );
  },
};

export const Tiles = memo(function Tiles({ width, height, d }: { width: number; height: number; d: string }) {
  return picture(width, height, null, P(d, "rgba(15,20,19,0.13)"));
});
