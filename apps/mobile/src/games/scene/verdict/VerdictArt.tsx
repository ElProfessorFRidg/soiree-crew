import { memo } from "react";
import { Path } from "react-native-svg";
import { paint } from "../colours";
import { all, B, C, G, OUT, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { f1 } from "../shapes";
import { STEEL } from "../things";
import { DISH, questionIn, type Box, type VerdictLayout } from "./layout";

const { ink, cream, amber, amberEdge } = paint;
const BONE = "#EFE6D0";
const BONE_DARK = "#C6B793";
const WOOD = "#B4622F";
const WOOD_DARK = "#8A431C";
const WOOD_LIT = "#D98B57";
const STEEL_LIT = "#5C726C";
const LEAD = "#F6D9A0";

/** An iron weight, `s` wide, standing on 0. */
const iron = (s: number, fill: string = STEEL, lit: string = STEEL_LIT): React.ReactElement => {
  const h = s * 0.86;
  const line = Math.max(2, (OUT * s) / 34);
  return all(
    P(`M${f1(-s * 0.2)} ${f1(-h)}C${f1(-s * 0.24)} ${f1(-h * 1.42)} ${f1(s * 0.24)} ${f1(-h * 1.42)} ${f1(s * 0.2)} ${f1(-h)}`, null, ink, s * 0.15),
    P(`M${f1(-s * 0.34)} ${f1(-h)}H${f1(s * 0.34)}L${f1(s * 0.47)} -1H${f1(-s * 0.47)}Z`, fill, ink, line),
    P(`M${f1(-s * 0.24)} ${f1(-h * 0.8)}L${f1(-s * 0.31)} ${f1(-h * 0.24)}`, null, lit, s * 0.12),
  );
};
export const Iron = memo(function Iron({ size }: { size: number }) {
  return pictureAt(1, [-size * 0.6, -size * 1.4, size * 1.2, size * 1.5], iron(size));
});

/** The post, and the foot with a hollow for the votes that are still to come. */
export const Stand = memo(function Stand({ layout, width, base }: { layout: VerdictLayout; width: number; base: number }) {
  const { pivot, foot, k, after } = layout;
  const { x } = pivot;
  // Once the scales go up their foot still comes out of the dock.
  const deeper = 100 + Math.max(after.alone.up, after.two.up);
  const w = 11 * k;
  const left = x - foot.half;
  const cap = 30 * k;
  return picture(
    width,
    base + 14,
    null,
    P(`M${f1(x - w)} ${f1(pivot.y)}H${f1(x + w)}V${f1(foot.top)}H${f1(x - w)}Z`, BONE, ink),
    P(`M${f1(x + w * 0.2)} ${f1(pivot.y)}H${f1(x + w - 1.75)}V${f1(foot.top)}H${f1(x + w * 0.2)}Z`, BONE_DARK),
    P(`M${f1(x - cap)} ${f1(foot.top + 3)}C${f1(x - cap * 0.87)} ${f1(foot.top - cap * 0.85)} ${f1(x + cap * 0.87)} ${f1(foot.top - cap * 0.85)} ${f1(x + cap)} ${f1(foot.top + 3)}Z`, BONE, ink),
    B(left, foot.top, foot.half * 2, foot.height + deeper, 8, WOOD, ink),
    B(left + 1.8, foot.top + 1.8, foot.half * 2 - 3.6, 7, 4, WOOD_LIT),
    B(left + 14, foot.top + 14, foot.half * 2 - 28, foot.height - 24, 5, WOOD_DARK, ink, 3),
  );
});

/** Around its own axis. */
export const Beam = memo(function Beam({ k, arm }: { k: number; arm: number }) {
  const a = arm / k;
  return pictureAt(
    k,
    [-a - 22, -26, 2 * a + 44, 52],
    P(`M${f1(-a - 10)} -7C${f1(-a * 0.5)} -9 -30 -17 0 -19C30 -17 ${f1(a * 0.5)} -9 ${f1(a + 10)} -7A7 7 0 0 1 ${f1(a + 10)} 7C${f1(a * 0.5)} 7 30 13 0 15C-30 13 ${f1(-a * 0.5)} 7 ${f1(-a - 10)} 7A7 7 0 0 1 ${f1(-a - 10)} -7Z`, BONE, ink),
    P(`M${f1(-a - 8)} 3C${f1(-a * 0.5)} 3 -30 7 0 9C30 7 ${f1(a * 0.5)} 3 ${f1(a + 8)} 3L${f1(a + 8)} 5.2C${f1(a * 0.5)} 5.2 30 11.2 0 13.2C-30 11.2 ${f1(-a * 0.5)} 5.2 ${f1(-a - 8)} 5.2Z`, BONE_DARK),
    C(0, -2, 17, amber, ink),
    C(0, -2, 5, ink),
  );
});

/** Two chains from the hook, and the hollow of the pan under the board. */
export const Chains = memo(function Chains({ layout }: { layout: VerdictLayout }) {
  const { k, chain, board } = layout;
  const w = board.width / 2 - 16 * k;
  const lines = `M0 4L${f1(-w)} ${f1(chain)}M0 4L${f1(w)} ${f1(chain)}`;
  const floor = chain + board.height;
  const d = DISH * k;
  return pictureAt(
    1,
    [-board.width / 2 - 4, -12, board.width + 8, floor + d + 16],
    P(lines, null, ink, 7 * k),
    // The links: the same dash all along, so that the chain never seems to slide.
    <Path d={lines} fill="none" stroke={BONE} strokeWidth={2.4 * k} strokeDasharray={`${f1(6 * k)} ${f1(7 * k)}`} />,
    C(0, 3, 8 * k, BONE, ink),
    P(`M${f1(-w)} ${f1(floor - 6)}C${f1(-w + 26 * k)} ${f1(floor + d)} ${f1(w - 26 * k)} ${f1(floor + d)} ${f1(w)} ${f1(floor - 6)}Z`, BONE_DARK, ink),
  );
});

/** How many votes are on this pan: with fourteen weights nobody counts. */
export const Tally = memo(function Tally({ count, k }: { count: number; k: number }) {
  const r = 17 * Math.max(0.9, k);
  const size = r * 1.42;
  return pictureAt(1, [-r - 4, -r - 4, 2 * r + 8, 2 * r + 8], C(0, 0, r, cream, ink), T(0, size * 0.36, String(count), "numeral", size, ink, "middle"));
});

export const Minus = memo(function Minus() {
  return pictureAt(1, [-20, -20, 40, 40], C(0, 0, 16, cream, ink), P("M-7 0H7", null, ink, 4.5));
});

/** The gavel, its striking face around `reach` to the side of the point it turns on. The head is 104 by 138. */
export const REACH = 300;
export const HEAD = 138;
export const Gavel = memo(function Gavel({ k, side }: { k: number; side: 1 | -1 }) {
  const head = all(
    B(-46, -126, 92, 120, 8, WOOD, ink),
    B(20, -124.2, 24.2, 116.4, 3, WOOD_DARK),
    P("M-28 -92V-42", null, WOOD_LIT, 8),
    B(-54, -138, 108, 30, 7, amber, ink),
    B(30, -136.2, 22.2, 26.4, 4, amberEdge),
    B(-54, -30, 108, 30, 7, amber, ink),
    B(30, -28.2, 22.2, 26.4, 4, amberEdge),
  );
  // The turning point is at 0,0, level with the handle.
  return pictureAt(
    k,
    side > 0 ? [-REACH - 60, -80, REACH + 130, 160] : [-70, -80, REACH + 130, 160],
    G(`scale(${side} 1)`, B(-REACH + 40, -13, REACH + 30, 26, 2, WOOD, ink), B(-REACH + 42, 3, REACH + 26, 8, 1, WOOD_DARK)),
    G(`translate(${-side * REACH} 66)`, head),
  );
});

export const Question = memo(function Question({ box, prompt, text }: { box: Box; prompt: string; text: string }) {
  const { lead, words, top } = questionIn(box, prompt, text);
  const size = fitSize(prompt, "title", lead, box.width);
  const x = box.width / 2;
  return picture(box.width, box.height, null, T(x, top + size * 0.86, prompt, "title", size, LEAD, "middle"), ...words.lines.map((line, i) => T(x, top + lead * 1.3 + words.size * 0.84 + i * words.pitch, line, "title", words.size, cream, "middle")));
});

/** A weight each, with what it weighs. */
export const IRON_ON_SHELF: ShelfObject = {
  wide: 1.2,
  tall: 1.24,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = (unit / 100) * 0.56;
    const size = Math.max(13 / k, fitSize(name, "numeral", 54, 156));
    const figures = fitSize(count, "numeral", 66, 90);
    return pictureAt(
      k,
      [-104, -216, 208, 222],
      P("M-34 -140C-48 -220 48 -220 34 -140", null, ink, 34),
      P("M-34 -140C-48 -220 48 -220 34 -140", null, hot ? "#F08A24" : STEEL, 26),
      P("M-66 -154H66L94 -2H-94Z", hot ? "#F08A24" : STEEL, ink),
      P("M50 -152H64L91 -4H72Z", hot ? "#B9561A" : "#17211F"),
      P("M-54 -142L-59 -114", null, hot ? "#FFE08A" : STEEL_LIT, 8),
      T(-4, -92, count, "numeral", figures, hot ? ink : cream, "middle"),
      hot ? P("M-42 -152L-30 -128L-42 -114L-28 -90M76 -36L58 -24L64 -2", null, ink, 5) : null,
      B(-95, -76, 190, 58, 6, tones.edge, ink),
      B(-93, -74, 186, 46, 4, tones.band),
      T(0, -51 + size * 0.36, name, "numeral", size, ink, "middle"),
    );
  },
};
