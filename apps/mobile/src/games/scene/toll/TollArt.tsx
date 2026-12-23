import { memo, type ReactElement } from "react";
import type { PlayingCard } from "@crew/games";
import { paint, personTones, type PersonTones } from "../colours";
import { bigCard, cardBack } from "../cards";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, star } from "../shapes";
import { CAR, type TollLayout } from "./layout";
import type { Lamp } from "./steps";

const { ink, cream, amber, vermilion } = paint;
const TAR = "#3C4744";
const TAR_SHADE = "#2F3937";
const STEEL = "#C4CCC8";
const STEEL_SHADE = "#8D9995";
const GLASS = "#1E3B45";
const GLINT = "#4E8391";
const SEA = "#2C6FB0";
const PASSED = "#2F8F63";

const wheel = (x: number, turn = 0): ReactElement => G(`translate(${x} -17) rotate(${turn})`, B(-20, -22, 40, 40, 9, "#151B19", ink, 5), P("M-12 -14V10M0 -14V10M12 -14V10", null, "#46524E", 4));

/** A car seen from behind, its driver's name across the boot. */
function car(tones: PersonTones, name: string, plate: string | null, crushed: boolean, glass?: ReactElement): ReactElement {
  const { band: paintwork, edge: shade } = tones;
  const size = fitSize(name, "numeral", 56, 184);
  return all(
    wheel(-86, crushed ? 16 : 0),
    wheel(86, crushed ? -16 : 0),
    P(crushed ? "M-98 -104L-92 -132L-66 -142L-8 -110L8 -110L62 -146L90 -134L98 -104Z" : "M-92 -104L-72 -156Q-67 -168 -52 -168H52Q67 -168 72 -156L92 -104Z", paintwork, ink, 5),
    crushed
      ? all(P("M-82 -106L-78 -124L-64 -129L-26 -108Z", GLASS, ink, 4), P("M82 -106L78 -125L62 -132L24 -108Z", GLASS, ink, 4), P("M-72 -108L-66 -120L-60 -112M66 -108L60 -122L50 -114", null, "#9CC3CE", 3))
      : all(P("M-74 -108L-58 -148Q-55 -155 -46 -155H46Q55 -155 58 -148L74 -108Z", GLASS, ink, 4), glass ?? all(P("M-60 -112L-46 -150H-22L-40 -112Z", GLINT), P("M-30 -112L-12 -150H-4L-22 -112Z", GLINT))),
    P("M-118 -28V-84Q-118 -106 -98 -108H98Q118 -106 118 -84V-28Z", paintwork, ink, 5),
    P("M-115.500 -52H115.500V-30H-115.500Z", shade),
    P("M96 -105.500Q115.500 -104 115.500 -84V-30H104V-80Q104 -98 90 -105.500Z", shade),
    P("M-100 -90H-113V-58H-100Z", vermilion, ink, 4),
    P(crushed ? "M100 -88H112V-74L104 -66L108 -58H100Z" : "M100 -90H113V-58H100Z", vermilion, ink, 4),
    T(0, -80 + size * 0.36, name, "numeral", size, ink, "middle"),
    // Hit, it loses its plate: the only number left is the one on the paper.
    G(
      crushed ? "rotate(5 118 -28)" : "",
      B(-124, -42, 248, 20, 8, STEEL, ink, 5),
      P("M-119 -33H119V-31Q119 -25 113 -25H-113Q-119 -25 -119 -31Z", STEEL_SHADE),
      plate && !crushed ? all(B(-58, -48, 116, 25, 4, cream, ink, 4), T(0, -30, plate, "bold", fitSize(plate, "bold", 16, 102), ink, "middle")) : null,
    ),
  );
}

export const Car = memo(function Car({ k, id, name, plate, crushed = false }: { k: number; id: string; name: string; plate: string | null; crushed?: boolean }) {
  return pictureAt(k, [-CAR.half - 6, -176, 2 * CAR.half + 12, 184], car(personTones(id), name, plate, crushed));
});

export const Shadow = memo(function Shadow({ k }: { k: number }) {
  return pictureAt(k, [-140, -18, 280, 32], G("scale(1 .1)", C(0, -30, 136, "rgba(15,20,19,0.4)")));
});

/** Two dice on a string behind the window: they always swing a little late. */
export const Dice = memo(function Dice({ k }: { k: number }) {
  const die = (x: number, y: number, turn: number, ...dots: ReactElement[]) => G(`translate(${x} ${y}) rotate(${turn})`, B(-8, -8, 16, 16, 3, cream, ink, 3), ...dots);
  return pictureAt(k, [-24, -4, 48, 48], P("M0 0L-9 20M0 0L10 24", null, cream, 2.5), die(-10, 27, -12, C(0, 0, 2.4, paint.red)), die(11, 32, 14, C(-3, -3, 2, paint.red), C(3, 3, 2, paint.red)));
});

/** A striped boom of `length` units, from 0 to the left. */
function boom(length: number, customs: boolean): ReactElement {
  const count = Math.max(1, Math.round(length / 34));
  const w = length / count;
  const stripes: ReactElement[] = [];
  for (let i = 0; i < count; i += 2) stripes.push(P(`M${f1(-i * w - w)} -8.500H${f1(-i * w - 8)}L${f1(-i * w)} 8.500H${f1(-i * w - w + 8)}Z`, customs ? SEA : vermilion));
  return all(B(-length, -11, length + 8, 22, 6, cream, ink, 5), ...stripes, P(`M${f1(-length + 3)} 4H4V8.500H${f1(-length + 3)}Z`, "rgba(15,20,19,0.25)"), B(-length, -11, length + 8, 22, 6, null, ink, 5));
}

export const Boom = memo(function Boom({ length, u, customs, label }: { length: number; u: number; customs: boolean; label: string }) {
  const l = length / u;
  return pictureAt(
    u,
    [-l - 40, -42, l + 60, 84],
    boom(l, customs),
    customs ? G(`translate(${f1(-l + 46)} 0)`, C(0, 0, 34, cream, ink, 5), C(0, 0, 27, null, paint.red, 7), B(-22, -9, 44, 18, 2, ink), T(0, 5, label, "bold", fitSize(label, "bold", 13, 40), cream, "middle")) : null,
  );
});

/** The booth, on the right of the road. */
export const Booth = memo(function Booth({ u, height: h, customs, label }: { u: number; height: number; customs: boolean; label: string }) {
  const box = `M-40 0V${f1(-h)}H46V0Z`;
  return pictureAt(
    u,
    [-60, -h - 38, 120, h + 42],
    P(box, customs ? "#3E6A8E" : "#D9A441", ink, 5),
    P(`M22 0V${f1(-h)}H46V0Z`, customs ? "#2B4C68" : "#A87A26"),
    h < 62 ? null : all(B(-28, -h + 14, 44, 30, 4, GLASS, ink, 4), P(`M-22 ${f1(-h + 40)}L-8 ${f1(-h + 18)}H4L-10 ${f1(-h + 40)}Z`, GLINT)),
    P(box, null, ink, 5),
    B(-54, -h - 32, 110, 34, 6, customs ? SEA : cream, ink, 5),
    T(1, -h - 8, label, "title", fitSize(label, "title", 22, 98), customs ? cream : ink, "middle"),
  );
});

export const Light = memo(function Light({ u, open }: { u: number; open: boolean }) {
  return pictureAt(u, [-14, -20, 40, 40], C(6, 0, 16, open ? "#5BD08F" : paint.coral, ink, 5), C(1, -5, 4, cream));
});

/** The ground on both sides, and the road down to its end. */
export const Land = memo(function Land({ layout, width, height, colour }: { layout: TollLayout; width: number; height: number; colour: string }) {
  const { x, y } = layout.far;
  const reach = (width - 2 * Math.min(x, width - x) + width) * 0.95;
  const h = height - y;
  return pictureAt(
    1,
    [0, 0, width, height],
    B(-6, y, width + 12, h + 10, 0, colour, ink, 5),
    P(`M${x - 9} ${y}H${x + 9}L${f1(x + reach)} ${height}H${f1(x - reach)}Z`, TAR, ink, 5),
    P(`M${x + 5} ${y + 2}H${x + 7}L${f1(x + reach * 0.98)} ${height}H${f1(x + reach * 0.74)}Z`, TAR_SHADE),
    P(`M${x - 7} ${y + 3}L${f1(x - reach * 0.9)} ${height}M${x + 7} ${y + 3}L${f1(x + reach * 0.9)} ${height}`, null, cream, 3.5),
  );
});

/** Each thing beside the road comes back this much larger: one step of it is a loop. */
export const RATIO = 1.7;
export const Lane = memo(function Lane({ depth }: { depth: number }) {
  const parts: ReactElement[] = [];
  for (let i = 0; i < 8; i++) {
    const a = depth * 1.5 * RATIO ** -i;
    const c = a * 0.72;
    if (a < 5) break;
    parts.push(P(`M${f1(-c * 0.05)} ${f1(c)}H${f1(c * 0.05)}L${f1(a * 0.05)} ${f1(a)}H${f1(-a * 0.05)}Z`, cream));
    for (const side of [-1, 1]) {
      const [x, h, w] = [side * a * 1.16, a * 0.3, a * 0.07];
      parts.push(B(x - w / 2, a * 0.8 - h, w, h, w * 0.3, cream, ink, Math.min(4, a * 0.02 + 1)), B(x - w / 2, a * 0.8 - h * 0.8, w, h * 0.3, 0, vermilion));
    }
  }
  return pictureAt(1, [-depth * 2, 0, depth * 4, depth * 1.6], ...parts);
});

const LAMP: Readonly<Record<Lamp, string>> = { done: PASSED, here: amber, bad: paint.red, ahead: "#50605B" };
/** Over the road: the five gates, and what each one became. */
export const Beam = memo(function Beam({ width, height, drop, lamps, customs }: { width: number; height: number; drop: number; lamps: string; customs: string }) {
  const list = lamps.split(",") as Lamp[];
  const w = (width - 32) / list.length;
  const tall = height / 40;
  return picture(
    width,
    height + drop,
    null,
    P(`M8 8V${drop}M${width - 8} 8V${drop}`, null, ink, 17),
    P(`M8 8V${drop}M${width - 8} 8V${drop}`, null, STEEL_SHADE, 8),
    B(0, 0, width, height, 6, "#26332F", ink, 5),
    ...list.map((lamp, i) => {
      const x = 16 + i * w;
      const text = i === 1 ? customs : String(i + 1);
      return all(
        B(x + 3, 6, w - 6, height - 12, 5, LAMP[lamp], ink, 3),
        lamp === "done"
          ? G(`translate(${f1(x + w / 2)} ${f1(height / 2)}) scale(${tall.toFixed(2)})`, P("M-9 0L-3 7L9 -7", null, cream, 5))
          : i === 1
            ? T(x + w / 2, height / 2 + 6 * tall, text, "title", fitSize(text, "title", 19 * tall, w - 14), lamp === "here" ? ink : cream, "middle")
            : T(x + w / 2, height / 2 + 8 * tall, text, "numeral", 24 * tall, lamp === "here" ? ink : cream, "middle"),
      );
    }),
  );
});

/** A road sign hung from the gantry: a card, or the back of the next one. */
export const CardSign = memo(function CardSign({ card, letter, width, height }: { card: PlayingCard | null; letter: string; width: number; height: number }) {
  const hang = `M${f1(width * 0.22)} -16V4M${f1(width * 0.78)} -16V4`;
  return pictureAt(1, [0, -18, width, height + 18], P(hang, null, ink, 9), P(hang, null, STEEL_SHADE, 3.5), card ? bigCard(card, letter, width, height) : cardBack(width, height));
});

/** Behind the roof, at the moment of the hit. */
export const Burst = memo(function Burst({ k, tall }: { k: number; tall: number }) {
  return pictureAt(
    k,
    [-190, -140, 380, 280],
    G(`scale(1.25 ${tall.toFixed(2)})`, P(star({ cx: 0, cy: 0, spikes: 15, inner: 84, outer: 138, jitter: 0.2, seed: 3 }), amber, ink, 5), P(star({ cx: 0, cy: 0, spikes: 13, inner: 60, outer: 112, jitter: 0.2, seed: 8 }), cream)),
  );
});

/** The boom broken in a V on the roof. Drawn in px, on the whole scene. */
export const Broken = memo(function Broken({ layout, width, height, customs }: { layout: TollLayout; width: number; height: number; customs: boolean }) {
  const { u, k, far, ground, lifted, boom: arm } = layout;
  const roof = { x: far.x, y: ground - lifted - 116 * k };
  const from = { x: arm.x, y: Math.min(arm.y, roof.y + 24 * u) };
  const turn = (Math.atan2(from.y - roof.y, from.x - roof.x) * 180) / Math.PI;
  const near = Math.hypot(from.x - roof.x, from.y - roof.y) / u;
  const rest = Math.min(150, (arm.length - near * u) / u);
  return pictureAt(
    1,
    [0, 0, width, height],
    G(`translate(${f1(from.x)} ${f1(from.y)}) rotate(${f1(turn)}) scale(${u})`, boom(near + 4, customs), C(6, 0, 13, paint.slate, ink, 5)),
    G(`translate(${f1(roof.x + 4)} ${f1(roof.y)}) rotate(14) scale(${u})`, boom(rest, customs)),
    G(`translate(${f1(roof.x)} ${f1(roof.y)}) scale(${u})`, P(star({ cx: 0, cy: 0, spikes: 7, inner: 9, outer: 24, jitter: 0.3, seed: 5 }), cream, ink, 4)),
  );
});

/** A chequered flag, on either side of the end of the road. */
export const Flag = memo(function Flag({ u, side }: { u: number; side: 1 | -1 }) {
  const cloth = "M0 -108L70 -96V-46L0 -58Z";
  const squares: ReactElement[] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) squares.push(B(6 + i * 16, -104 + j * 16 + i * 3, 16, 16, 0, ink));
  return pictureAt(u, [side === 1 ? -8 : -78, -118, 86, 124], G(`scale(${side} 1)`, P("M0 0V-112", null, ink, 9), P(cloth, cream, ink, 5), ...squares, P(cloth, null, ink, 5)));
});

/** On the shelf: a car each, the count in the back window. Who took the most has a boom on the roof. */
export const CAR_ON_SHELF: ShelfObject = {
  wide: 1.14,
  tall: 0.96,
  draw: ({ name, count, tones, hot, unit }) => {
    const q = (unit / 100) * 0.4;
    const readable = 13 / q;
    const size = Math.max(readable, fitSize(name, "numeral", 56, 184));
    const plate = textWidth(name, "numeral", size) + 30;
    return pictureAt(
      q,
      [-150, -224, 300, 228],
      hot ? G("translate(0 -92) scale(1 .72)", P(star({ cx: 0, cy: 0, spikes: 15, inner: 96, outer: 150, jitter: 0.2, seed: 3 }), amber, ink, 5)) : null,
      car(tones, plate > 214 ? "" : name, null, false, T(0, -112, count, "numeral", 48, cream, "middle")),
      plate > 214 ? all(B(-plate / 2, -104, plate, size * 1.1, 6, tones.band, ink, 5), T(0, -104 + size * 0.9, name, "numeral", size, ink, "middle")) : null,
      hot ? G("translate(92 -176) rotate(8)", boom(176, false)) : null,
    );
  },
};
