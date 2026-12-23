import { memo, type ReactElement } from "react";
import type { PlayingCard } from "@crew/games";
import { bigCard } from "../cards";
import { paint, personTones, type PersonTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, seeded, star } from "../shapes";
import { WRECK } from "./layout";

const { ink, cream, amber } = paint;
const STEEL = "#C4CCC8";
const STEEL_SHADE = "#8D9995";
const NAME = { size: 58, room: 206 } as const;

/** A glove in its player's colour, their name across the cuff. Only rivets and edges are steel. */
function glove({ band, edge }: PersonTones, name: string | null, arm: number, deep: string): ReactElement {
  const size = name ? fitSize(name, "numeral", NAME.size, NAME.room) : 0;
  const finger = (i: number): ReactElement => {
    const x = -96 + i * 48;
    const lift = [4, -2, 0, 9][i]!;
    const top = -186 + lift;
    return all(
      B(x, top, 48, 74 - lift, 19, band, ink, 5),
      P(`M${x + 33} ${top + 3}Q${x + 45.5} ${top + 5} ${x + 45.5} ${top + 20}V-116H${x + 33}Z`, edge),
      P(`M${x + 11} ${top + 26}V${top + 20}Q${x + 12} ${top + 12} ${x + 20} ${top + 11}`, null, cream, 4),
    );
  };
  return all(
    arm > 0 ? P(`M-112 -10H112V${f1(arm)}H-112Z`, deep, ink, 5) : null,
    P("M-88 -78L-100 -130Q-102 -152 -84 -152H84Q102 -152 100 -130L88 -78Z", band, ink, 5),
    P("M60 -149.500H84Q99 -149 97.500 -130L86 -80H54Z", edge),
    finger(0),
    finger(1),
    finger(2),
    finger(3),
    // The thumb goes over the fingers: that is what makes it a fist.
    P("M-98 -92C-124 -100 -128 -132 -104 -142C-92 -147 -80 -142 -66 -140L4 -139Q26 -137 26 -119Q26 -101 4 -100L-40 -98C-60 -96 -76 -86 -98 -92Z", band, ink, 5),
    P("M-100 -95C-78 -90 -62 -99 -40 -101L4 -103Q17 -104 21 -111Q18 -112 4 -112L-44 -109C-66 -106 -82 -98 -104 -103Z", edge),
    P("M2 -130Q14 -129 15 -121", null, cream, 4),
    P("M-92 -76H92L140 4H-140Z", band, ink, 5),
    P("M58 -73H90L135 1.500H88Z", edge),
    P("M-102 -88H102L108 -70H-108Z", STEEL, ink, 5),
    P("M62 -85.500H100.500L104.500 -72.500H66Z", STEEL_SHADE),
    ...[-84, -42, 0, 42, 84].map((x) => C(x, -79, 3.6, ink)),
    name ? T(0, -34 + size * 0.36, name, "numeral", size, ink, "middle") : null,
  );
}

export const Fist = memo(function Fist({ k, id, name, arm }: { k: number; id: string; name: string; arm: number }) {
  const tones = personTones(id);
  return pictureAt(k, [-146, -192, 292, 200 + arm], glove(tones, name, arm, tones.deep));
});

/** The total, riveted on the cuff. */
export const Total = memo(function Total({ k, text }: { k: number; text: string }) {
  return pictureAt(k, [-86, -104, 172, 44], B(-82, -101, 164, 36, 7, cream, ink, 5), T(0, -73, text, "numeral", fitSize(text, "numeral", 31, 146), ink, "middle"));
});

/** What is left of it: flat, but whole, and still signed. */
export const Wreck = memo(function Wreck({ k, id, name }: { k: number; id: string; name: string }) {
  const { band, edge } = personTones(id);
  const size = name ? fitSize(name, "numeral", 40, 206) : 0;
  const finger = (x: number, y: number, turn: number, w = 58) => G(`translate(${x} ${y}) rotate(${turn})`, B(-w / 2, -17, w, 34, 16, band, ink, 5), P(`M${-w / 2 + 8} 13H${w / 2 - 8}`, null, edge, 5), P(`M${-w / 2 + 12} -8H${-w / 2 + 24}`, null, cream, 4));
  return pictureAt(
    k,
    [-172, -WRECK.tall - 8, 344, WRECK.tall + 14],
    finger(-116, -62, 24, 64),
    finger(104, -66, -20, 60),
    finger(-64, -78, -9),
    finger(52, -79, 8),
    finger(-6, -80, 3, 62),
    // A plaster on the worst one.
    G("translate(-6 -84) rotate(-14)", B(-24, -7, 48, 14, 6, cream, ink, 3.5), P("M-7 -5V5M7 -5V5", null, ink, 2.5)),
    G("translate(-6 -84) rotate(72)", B(-20, -7, 40, 14, 6, cream, ink, 3.5)),
    P("M-114 -52L-142 -4Q-142 3 -134 3H134Q142 3 142 -4L114 -52Z", band, ink, 5),
    P("M88 -49H112L138 -5Q138 0.500 134 0.500H108Z", edge),
    P("M-124 -64L-86 -54L-48 -66L-8 -55L34 -67L76 -55L122 -65L128 -48L78 -39L34 -51L-8 -39L-48 -50L-86 -38L-130 -47Z", STEEL, ink, 5),
    ...[[-104, -51], [-48, -58], [-8, -47], [34, -59], [100, -53]].map(([x, y]) => C(x!, y!, 3.4, ink)),
    name ? T(0, -21 + size * 0.36, name, "numeral", size, ink, "middle") : null,
  );
});

/** Face down: chevrons in the colours of whoever holds it. */
export const Back = memo(function Back({ k, id, width: w, height: h }: { k: number; id: string; width: number; height: number }) {
  const { band, floor, wall } = personTones(id);
  const inner = { left: 13, right: w - 13, mid: w / 2 };
  const rows = Math.floor((h - 46) / 30);
  return pictureAt(
    k,
    [0, 0, w, h],
    B(3, 3, w - 6, h - 6, 12, cream, ink, 5),
    B(12, 12, w - 24, h - 24, 7, wall, ink, 3.5),
    ...Array.from({ length: rows }, (_, i) => {
      const y = 36 + i * 30;
      return P(`M${inner.left} ${y}L${inner.mid} ${y - 20}L${inner.right} ${y}V${y + 14}L${inner.mid} ${y - 6}L${inner.left} ${y + 14}Z`, i % 2 ? floor : band);
    }),
    B(12, 12, w - 24, h - 24, 7, null, ink, 3.5),
  );
});

export const Face = memo(function Face({ k, card, letter, width, height, torn = false }: { k: number; card: PlayingCard; letter: string; width: number; height: number; torn?: boolean }) {
  return pictureAt(
    k,
    [0, 0, width, height],
    bigCard(card, letter, width, height),
    // Bent, but the value stays whole.
    torn ? P(`M${width - 5} ${f1(height * 0.16)}L${f1(width * 0.82)} ${f1(height * 0.2)}L${f1(width * 0.9)} ${f1(height * 0.27)}M5 ${f1(height * 0.86)}L${f1(width * 0.2)} ${f1(height * 0.82)}L${f1(width * 0.3)} ${f1(height * 0.92)}`, null, ink, 4) : null,
  );
});

const next = seeded(11);
const RAYS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 + (next() - 0.5) * 0.12;
  const far = (i % 2 ? 158 : 214) * (0.9 + next() * 0.2);
  const half = (i % 2 ? 0.15 : 0.19) + next() * 0.03;
  const at = (angle: number, r: number) => `${f1(Math.cos(angle) * r)} ${f1(Math.sin(angle) * r)}`;
  return `M${at(a - half, 58)}L${at(a, far)}L${at(a + half, 58)}Z`;
});

/** Two fists meeting: rays that shoot out, not a ball of fire. */
export const Clash = memo(function Clash({ k, turned }: { k: number; turned: boolean }) {
  const body = G(
    turned ? "scale(.7 1.1)" : "scale(1.1 .7)",
    ...RAYS.map((ray, i) => P(ray, i % 2 ? cream : amber, ink, 4.5)),
    P(star({ cx: 0, cy: 0, spikes: 14, inner: 66, outer: 92, jitter: 0.12, seed: 4 }), cream),
  );
  return pictureAt(k, [-250, -250, 500, 500], body);
});

const BITS = ["M-16 -10L12 -14L18 8L-8 14Z", "M-12 -14L16 -6L8 14L-16 6Z", "M-9 0A9 9 0 1 0 9 0A9 9 0 1 0 -9 0Z"] as const;
export const Bit = memo(function Bit({ k, n, id }: { k: number; n: number; id: string }) {
  return pictureAt(k, [-24, -24, 48, 48], P(BITS[n % 3]!, n % 3 === 2 ? STEEL : personTones(id).band, ink, 4.5));
});

/** The table: one colour per player, a torn line in between. */
export const Floor = memo(function Floor({ width, height, x, y, across, first, second }: { width: number; height: number; x: number; y: number; across: boolean; first: string; second: string }) {
  const n = 10;
  const long = across ? height : width;
  const seam = Array.from({ length: n + 1 }, (_, i) => {
    const along = -10 + (i * (long + 20)) / n;
    const off = i % 2 ? 12 : -12;
    return across ? `${f1(x + off)} ${f1(along)}` : `${f1(along)} ${f1(y + off)}`;
  }).join("L");
  return picture(width, height, null, B(-6, -6, width + 12, height + 12, 0, first), P(`M${seam}${across ? `L${width + 10} ${height + 10}V-10Z` : `V${height + 10}H-10Z`}`, second, ink, 5));
});

/** On the shelf a fist holds up its number. */
export const FIST_ON_SHELF: ShelfObject = {
  wide: 1.12,
  tall: 1.24,
  draw: ({ name, count, tones, hot, unit }) => {
    const q = (unit / 100) * 0.36;
    const size = Math.max(13 / q, fitSize(name, "numeral", NAME.size, NAME.room));
    const plate = textWidth(name, "numeral", size) + 30;
    const wide = plate > 262;
    return pictureAt(
      q,
      [-Math.max(150, plate / 2 + 6), -344, Math.max(300, plate + 12), 352],
      hot ? G("translate(0 -236) scale(.8 .56)", P(star({ cx: 0, cy: 0, spikes: 15, inner: 104, outer: 176, jitter: 0.2, seed: 6 }), amber, ink, 6)) : null,
      G("translate(-62 -316)", B(3, 3, 118, 150, 12, cream, ink, 5), T(62, 104, count, "numeral", fitSize(count, "numeral", 104, 100), paint.red, "middle")),
      glove(tones, wide ? null : name, 0, tones.deep),
      wide ? all(B(-plate / 2, -64, plate, 66, 8, tones.band, ink, 5), T(0, -31 + size * 0.36, name, "numeral", size, ink, "middle")) : null,
    );
  },
};
