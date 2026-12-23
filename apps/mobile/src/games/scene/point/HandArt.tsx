import { memo } from "react";
import { paint, personTones } from "../colours";
import { all, B, C, G, OUT, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { f1 } from "../shapes";
import type { HandBox, HandWords } from "./layout";

const { ink, cream, red } = paint;
/** A fan's foam hand: light, to be read on every colour a person can have. */
const FOAM = "#FFD23F";
const SHADE = "#DB9A1B";
const LIT = "#FFF1AE";
const CUFF = "#D8432F";

interface Foam {
  face: string;
  shade: string;
  lit: string;
}
const YELLOW: Foam = { face: FOAM, shade: SHADE, lit: LIT };

/** The hand from its palm, 352 wide around 0, palm from 0 to `palm`, index up to -`index`. 0: a closed fist. */
function hand(palm: number, index: number, { face, shade, lit }: Foam) {
  const up = index > 0;
  const top = up ? -index : -30;
  const d = `M-112 ${f1(palm)}C-138 ${f1(palm - 34)} -158 ${f1(palm - 56)} -160 ${f1(palm * 0.62)}C-188 ${f1(palm * 0.54)} -190 ${f1(palm * 0.2)} -158 ${f1(palm * 0.15)}C-158 ${f1(palm * 0.08)} -150 20 -146 10L-146 ${f1(top + (up ? 50 : 34))}${up ? `A50 50 0 0 1 -46 ${f1(top + 50)}` : "C-144 -40 -50 -40 -46 -2"}L-46 -8C-46 -48 20 -50 22 -12C24 -44 86 -42 88 -6C92 -32 156 -26 160 18L166 ${f1(palm * 0.56)}C166 ${f1(palm - 60)} 142 ${f1(palm - 24)} 118 ${f1(palm)}Z`;
  return all(
    P(d, face),
    P(`M160 18L166 ${f1(palm * 0.56)}C166 ${f1(palm - 60)} 142 ${f1(palm - 24)} 118 ${f1(palm)}H76C112 ${f1(palm - 24)} 138 ${f1(palm - 64)} 138 ${f1(palm * 0.52)}L132 -14C148 -10 158 0 160 18Z`, shade),
    P(`M-46 ${up ? -8 : -2}V34M22 -12V30M88 -6V32M-158 ${f1(palm * 0.15)}C-150 ${f1(palm * 0.24)} -146 ${f1(palm * 0.36)} -148 ${f1(palm * 0.5)}`, null, ink),
    P(up ? `M-126 ${f1(top + 52)}V-6` : "M-126 6V18", null, lit, 9),
    P("M-4 -20H2M66 -16H70", null, lit, 8),
    P(d, null, ink),
  );
}

/** The giant hand, around the middle of the top of its palm. */
export const Hand = memo(function Hand({ k, palm, index }: Pick<HandBox, "k" | "palm" | "index">) {
  return pictureAt(k, [-196, -index - 40, 372, palm + index + 46], hand(palm, index, YELLOW));
});

export const Words = memo(function Words({ box, words }: { box: HandBox["words"]; words: HandWords }) {
  const { main, sub, top } = words;
  const { width, beside } = box;
  const x = beside ? 0 : width / 2;
  const at = beside ? "start" : "middle";
  const fill = beside ? cream : ink;
  return picture(
    width,
    box.height,
    null,
    ...main.lines.map((line, i) => T(x, top + main.size * 0.84 + i * main.pitch, line, "title", main.size, fill, at)),
    ...(sub ? sub.lines.map((line, i) => T(x, top + main.height + 8 + sub.size * 0.84 + i * sub.pitch, line, "bold", sub.size, fill, at)) : []),
  );
});

/** A number as tall as the palm. */
export const Figure = memo(function Figure({ box, text }: { box: HandBox; text: string }) {
  const size = Math.min(300, (box.palm - 24) * 1.12) * box.k;
  return pictureAt(1, [-size, 0, 2 * size, box.palm * box.k], T(-6 * box.k, (box.palm * box.k) / 2 + size * 0.35 - 6 * box.k, text, "numeral", size, ink, "middle"));
});

/** A name on a board, around its middle, with a line under it. */
export const Placard = memo(function Placard({ id, name, sub, width, height }: { id: string; name: string; sub?: string; width: number; height: number }) {
  const { band, edge } = personTones(id);
  const line = sub ? fitSize(sub, "bold", Math.min(24, height * 0.19), width - 30) : 0;
  const size = fitSize(name, "numeral", (height - 12 - line * 1.3) * 0.86, width - 34);
  const y = -height / 2;
  const middle = y + (height - 10 - line * 1.35) / 2;
  const nails = height > 70;
  return pictureAt(
    1,
    [-width / 2, y, width, height],
    B(-width / 2 + 1.75, y + 1.75, width - 3.5, height - 3.5, 8, edge, ink),
    B(-width / 2 + 3.5, y + 3.5, width - 7, height - 7 - Math.max(5, Math.min(10, height * 0.08)), 6, band),
    ...(nails ? [C(-width / 2 + 14, y + 14, 2.8, ink), C(width / 2 - 14, y + 14, 2.8, ink)] : []),
    T(0, middle + size * 0.36, name, "numeral", size, ink, "middle"),
    sub ? T(0, height / 2 - 14 - line * 0.18, sub, "bold", line, ink, "middle") : null,
  );
});

/** A hand from its side, its fingertip on the origin, pointing right; `up` puts its thumb on the other side. */
export const Pointer = memo(function Pointer({ k, mirrored = false, flipped = false }: { k: number; mirrored?: boolean; flipped?: boolean }) {
  const o = OUT / Math.max(0.5, k);
  const knuckles = ([[-116, 18, 64, 17], [-112, 35, 58, 16], [-106, 51, 48, 15]] as const).map(([x, y, w, h]) => B(x, y, w, h, 8, FOAM, ink, o));
  return pictureAt(
    k,
    [-206, -74, 412, 148],
    G(
      `scale(${mirrored ? -1 : 1} ${flipped ? -1 : 1})`,
      P("M-174 -20H-120C-104 -22 -92 -18 -78 -15L-14 -15A15.5 15.5 0 0 1 -14 16L-60 18L-60 66H-150L-174 60Z", FOAM, ink, o),
      P("M-150 52H-62V65H-148Z", SHADE),
      ...knuckles,
      P("M-92 -6H-18", null, LIT, 5),
      G("translate(-142 4) rotate(12)", B(0, -6, 66, 24, 12, FOAM, ink, o), P("M12 1H48", null, LIT, 4)),
      B(-200, -30, 38, 98, 8, CUFF, ink, o),
      P("M-181 -25V63", null, cream, 9),
    ),
  );
});

/** The same hand from the front: its finger comes at whoever looks. Around its middle, 185 each way. */
export const Front = memo(function Front({ k }: { k: number }) {
  const finger = (x: number, y: number, turn: number, w: number, h: number) => G(`translate(${x} ${y}) rotate(${turn})`, B(-w / 2, -h / 2, w, h, h / 2, FOAM, ink), P(`M${f1(-w / 2 + h * 0.5)} ${f1(-h * 0.24)}H${f1(w * 0.12)}`, null, LIT, 6));
  return pictureAt(
    k,
    [-190, -200, 400, 380],
    G("translate(118 -112) rotate(38)", B(-92, -74, 184, 60, 12, CUFF, ink), P("M-84 -44H84", null, cream, 13)),
    P("M-8 -120C20 -168 110 -160 150 -110C190 -60 186 20 140 62C100 98 20 70 -10 20Z", FOAM, ink),
    P("M168 -84C192 -34 180 24 140 60C112 86 66 78 34 56C96 60 150 6 168 -84Z", SHADE),
    finger(128, -24, -52, 104, 44),
    finger(104, 20, -46, 108, 46),
    finger(68, 62, -40, 108, 48),
    P("M42 -112C58 -96 74 -78 84 -58L52 86L-46 156A104 104 0 0 1 -120 -22Z", FOAM, ink),
    finger(-6, -104, -34, 128, 50),
    C(-46, 52, 104, ink),
    C(-50, 48, 102, FOAM, ink),
    P("M-134 24A88 88 0 0 1 -76 -36", null, LIT, 11),
    G("translate(-46 60)", P("M-15 8V-2a15 15 0 0 1 30 0v18M-35 14V-2a35 35 0 0 1 70 0v24M-55 16V-2a55 55 0 0 1 110 0v18", null, SHADE, 7)),
  );
});

/** How many fingers a board has. */
export const Count = memo(function Count({ count, r }: { count: number; r: number }) {
  const size = fitSize(String(count), "numeral", r * 1.5, r * 1.6);
  return pictureAt(1, [-r - 2, -r - 2, 2 * r + 4, 2 * r + 4], C(0, 0, r - 1, cream, ink, 3), T(0, size * 0.36, String(count), "numeral", size, red, "middle"));
});

/** A foam hand each, taller for whoever was pointed at the most. */
export const HAND_ON_SHELF: ShelfObject = {
  wide: 1.02,
  tall: 1.12,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = (unit / 100) * 0.28;
    const size = Math.max(13 / k, fitSize(name, "numeral", 82, 290));
    const digits = fitSize(count, "numeral", 124, 190);
    return pictureAt(
      k,
      [-182, -400, 364, 404],
      G("translate(4 -254)", hand(180, hot ? 140 : 0, hot ? YELLOW : { face: "#E9DFC4", shade: "#BFB08A", lit: cream })),
      T(-2, -132, count, "numeral", digits, ink, "middle"),
      B(-166, -92, 332, 88, 12, tones.edge, ink, 8),
      B(-161, -87, 322, 66, 8, tones.band),
      T(0, -54 + size * 0.36, name, "numeral", size, ink, "middle"),
    );
  },
};
