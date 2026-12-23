import { memo } from "react";
import { paint, personTones, type PersonTones } from "../colours";
import { polar, ring, wedge } from "../arcs";
import { all, arcText, B, C, G, OUT, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1 } from "../shapes";
import { copiesOf, pegsOf, sliceName, type Lifted, type WheelLayout } from "./geometry";

const { ink, cream, creamShade, amber, vermilion, vermilionShade } = paint;
const AMBER_SHADE = "#B97C17";

/** Post, legs and the empty board they carry. Everything that never moves, behind the wheel. */
export const Stand = memo(function Stand({ layout, width, base }: { layout: WheelLayout; width: number; base: number }) {
  const { cx, cy, rim: R, board } = layout;
  const w = R * 0.15;
  const foot = base + 4;
  const top = cy - R;
  const leg = (s: 1 | -1) =>
    all(
      P(`M${cx + s * w} ${cy}L${cx + s * w * 2.6} ${cy}L${cx + s * R * 0.86} ${foot}L${cx + s * (R * 0.86 - w * 2)} ${foot}Z`, vermilion, ink),
      P(`M${cx + s * w * (s > 0 ? 2.05 : 1)} ${cy}L${cx + s * w * (s > 0 ? 2.6 : 1.5)} ${cy}L${cx + s * (R * 0.86 - (s > 0 ? 0 : w * 1.35))} ${foot}L${cx + s * (R * 0.86 - (s > 0 ? w * 0.7 : w * 2))} ${foot}Z`, vermilionShade),
    );
  return picture(
    width,
    base + 6,
    null,
    C(cx + 8, cy + 13, R, "rgba(10,16,14,0.32)"),
    P(`M${cx - 22} ${top - 34}H${cx + 22}V${cy}H${cx - 22}Z`, vermilionShade, ink),
    leg(-1),
    leg(1),
    Board({ x: cx - board.width / 2, y: board.y, width: board.width, height: board.height, face: vermilion, edge: vermilionShade }),
  );
});

/** A painted board with two screws. */
function Board({ x, y, width: w, height: h, face, edge }: { x: number; y: number; width: number; height: number; face: string; edge: string }) {
  return G(`translate(${f1(x)} ${f1(y)})`, B(2, 2, w - 4, h - 4, 6, face, ink), B(3.7, h - 9, w - 7.4, 5.4, 2, edge), C(12, h / 2 - 2, 3, ink), C(w - 12, h / 2 - 2, 3, ink));
}

/** The board once it has something to say, in the colour of who it names. */
export const NameBoard = memo(function NameBoard({ text, size, width, height, tones }: { text: string; size: number; width: number; height: number; tones: PersonTones }) {
  return picture(width, height, null, Board({ x: 0, y: 0, width, height, face: tones.band, edge: tones.edge }), T(width / 2, height / 2 - 2 + size * 0.35, text, "title", size, ink, "middle"));
});

export interface Seat {
  id: string;
  name: string;
}

/** The wheel itself: rim, slices with their names, pegs. One picture, turned as a whole. */
export const WheelFace = memo(function WheelFace({ players, layout }: { players: readonly Seat[]; layout: WheelLayout }) {
  const { rim: R, slices: r } = layout;
  const count = players.length * copiesOf(players.length);
  const size = 360 / count;
  const side = Math.min(9, size * 0.17);
  const pegs = pegsOf(count);
  const slots = Array.from({ length: count }, (_, i) => ({ start: i * size, seat: players[i % players.length]! }));
  const box = R + 4;
  return picture(
    2 * box,
    2 * box,
    [-box, -box, 2 * box, 2 * box],
    C(0, 0, R - 2, vermilion, ink),
    C(0, 0, r + 4, ink),
    ...slots.map(({ start, seat }) => {
      const tones = personTones(seat.id);
      const name = sliceName(seat.name, size, count, layout);
      const middle = start + size / 2;
      return all(
        P(wedge(start, start + size, r), tones.band),
        P(wedge(start, start + side, r), tones.edge),
        P(wedge(start, start + size, r * 0.37), tones.edge),
        name.radial
          ? G(`rotate(${f1(middle + side * 0.25)}) translate(0 ${f1(-name.radius)}) rotate(90)`, T(0, name.size * 0.36, seat.name, "numeral", name.size))
          : arcText(seat.name, name.size, name.radius, middle + side * 0.2),
      );
    }),
    ...slots.map(({ start }) => P(`M0 0L${polar(start, r + 2).map(f1).join(" ")}`, null, ink, OUT)),
    ...Array.from({ length: pegs }, (_, i) => {
      const [x, y] = polar((i * 360) / pegs, R * 0.938);
      return C(x, y, R * 0.032, cream, ink, 2.6);
    }),
  );
});

/** What the lifted slice leaves behind it. */
export const Hole = memo(function Hole({ layout, slot, size, colour }: { layout: WheelLayout; slot: number; size: number; colour: string }) {
  const box = layout.rim + 4;
  return picture(2 * box, 2 * box, [-box, -box, 2 * box, 2 * box], P(wedge(slot * size + 0.6, (slot + 1) * size - 0.6, layout.slices - 1), colour));
});

export const Hub = memo(function Hub({ r }: { r: number }) {
  return picture(
    2 * r + 8,
    2 * r + 12,
    [-r - 4, -r - 4, 2 * r + 8, 2 * r + 12],
    C(0, 4, r, ink, ink),
    C(0, 0, r, creamShade, ink),
    C(-r * 0.05, -r * 0.07, r * 0.86, cream),
    C(0, 0, r * 0.46, ink),
    C(-1, -2, r * 0.38, amber),
    G("rotate(24)", B(-r * 0.27, -r * 0.08, r * 0.54, r * 0.16, 1, ink)),
  );
});

/** The pointer in two pieces, a stiff leaf and its soft tip: they bend one after the other. Drawn around the pivot. */
export const PointerTip = memo(function PointerTip({ k }: { k: number }) {
  return picture(
    40 * k,
    40 * k,
    [-20 * k, -6, 40 * k, 40 * k],
    P(`M${-11 * k} ${-4 * k}H${11 * k}L${9 * k} ${9 * k}L0 ${28 * k}L${-9 * k} ${9 * k}Z`, cream, ink),
    P(`M${3 * k} -2H${9.4 * k}L${7.4 * k} ${8.4 * k}L${k} ${22 * k}Z`, creamShade),
  );
});
export const PointerLeaf = memo(function PointerLeaf({ k }: { k: number }) {
  return picture(
    40 * k,
    30 * k,
    [-20 * k, -3, 40 * k, 30 * k],
    P(`M${-15 * k} 0H${15 * k}L${13 * k} ${20 * k}Q0 ${25 * k} ${-13 * k} ${20 * k}Z`, amber, ink),
    P(`M${5 * k} 0H${13.3 * k}L${11.4 * k} ${19 * k}Q${8 * k} ${21 * k} ${4 * k} ${21.3 * k}Z`, AMBER_SHADE),
  );
});
export const Bracket = memo(function Bracket({ k }: { k: number }) {
  return picture(108 * k, 36 * k, [-54 * k, -28 * k, 108 * k, 36 * k], B(-50 * k, -24 * k, 100 * k, 28 * k, 7, vermilion, ink), B(-48.5 * k, -6 * k, 97 * k, 8 * k, 3, vermilionShade), C(-36 * k, -10 * k, 4 * k, ink), C(36 * k, -10 * k, 4 * k, ink));
});

/** The chosen slice. Box: `radius` + 6 on each side of its point, which is at the bottom. */
export const LiftedSlice = memo(function LiftedSlice({ slice, name, tones, radius, shadow = false }: { slice: Lifted; name: string; tones: PersonTones; radius: number; shadow?: boolean }) {
  const box = radius + 6;
  const view = [-box, -box, 2 * box, box + 8] as const;
  if (shadow) return picture(2 * box, box + 8, view, P(slice.shape, ink));
  return picture(2 * box, box + 8, view, P(slice.shape, tones.band), P(slice.shade, tones.edge), P(slice.shape, null, ink, OUT + 0.5), arcText(name, slice.name.size, slice.name.radius, -1.2));
});

const A = 33;
const R1 = 118;
const R2 = 38;
/** A slice standing on its cut tip. Whoever was chosen most is still under the pointer. One unit is 100 of the drawing. */
export const SLICE_ON_SHELF: ShelfObject = {
  wide: 1.34,
  tall: 1.08,
  draw: ({ name, count, tones, hot, unit }) => {
    const q = unit / 100;
    const size = Math.max(13 / q, fitSize(name, "numeral", 32, 92));
    const plate = textWidth(name, "numeral", size) > 96 ? textWidth(name, "numeral", size) + 12 : 0;
    return pictureAt(
      q,
      [-70, -122, 140, 126],
      G(
        `translate(0 ${f1(R2 * Math.cos((A * Math.PI) / 180))})`,
        P(ring(-A, A, R1, R2), hot ? amber : vermilion, ink),
        P(ring(-A, A, R1 - 12, R2), tones.band, ink, 3),
        P(ring(A - 8, A - 1, R1 - 14, R2 + 2), tones.edge),
        ...[-25, -8.5, 8.5, 25].map((a) => {
          const [x, y] = polar(a, R1 - 6);
          return C(x, y, 3.2, cream, ink, 2);
        }),
        T(0, -R2 - 8, count, "numeral", 32, ink, "middle"),
        plate ? B(-plate / 2, -R1 + 28 - size * 0.65, plate, size * 1.3, 4, tones.band, ink, 3) : null,
        T(0, -R1 + 28 + size * 0.36, name, "numeral", size, ink, "middle"),
        hot ? G(`translate(0 ${-R1 - 15})`, P("M-10 6H10L8 14L0 30L-8 14Z", cream, ink), P("M-14 -4H14L12 13Q0 18 -12 13Z", amber, ink)) : null,
      ),
    );
  },
};
