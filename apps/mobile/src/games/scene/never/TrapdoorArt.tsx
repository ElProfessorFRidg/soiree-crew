import { memo } from "react";
import { paint, personTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize } from "../metrics";
import { sentence } from "../sentence";
import { f1 } from "../shapes";
import { SMALLEST, type TrapLayout } from "./layout";

const { ink, cream, red, vermilion, vermilionShade } = paint;
const IRON = "#1F7386";
const IRON_DARK = "#124E5C";
const IRON_LIT = "#3C97A9";
const HOLE = "#0B2229";
const LIP_LIT = "#EE7A5E";

/** The machine without anybody in it: its body, a hole per person, the bottom of the bin. */
export const Machine = memo(function Machine({ layout, width, base }: { layout: TrapLayout; width: number; base: number }) {
  const { machine: m, cells, bin } = layout;
  return picture(
    width,
    base + 12,
    null,
    B(m.x, m.y, m.width, m.height + 20, 8, IRON, ink),
    P(`M${f1(m.x + 2)} ${f1(m.y + 8)}H${f1(m.x + 9)}V${f1(base + 12)}H${f1(m.x + 2)}Z`, IRON_LIT),
    P(`M${f1(m.x + m.width - 10)} ${f1(m.y + 8)}H${f1(m.x + m.width - 2)}V${f1(base + 12)}H${f1(m.x + m.width - 10)}Z`, IRON_DARK),
    ...cells.map((c, i) => <G0 key={i} x={c.x} y={c.y} width={c.width} height={c.height} />),
    P(`M${f1(m.x + 8)} ${f1(base - bin)}H${f1(m.x + m.width - 8)}V${f1(base + 12)}H${f1(m.x + 8)}Z`, HOLE, ink),
  );
});
const G0 = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => B(x, y, width, height, 6, HOLE, ink);

/** The front of the bin, over whoever is falling into it, with the question on it. */
export const BinFront = memo(function BinFront({ width, height, text }: { width: number; height: number; text: string }) {
  const size = fitSize(text, "title", Math.min(34, height * 0.5), width - 40);
  return picture(width, height + 8, null, P(`M2 2H${f1(width - 2)}V${f1(height + 8)}H2Z`, vermilion, ink), B(4, 4, width - 8, 6, 1, LIP_LIT), T(width / 2, 6 + height / 2 + size * 0.3, text, "title", size, cream, "middle"));
});

export const Flap = memo(function Flap({ width, height }: { width: number; height: number }) {
  return picture(width, height + 8, [-2, -4, width, height + 8], B(0, 0, width - 4, height, 3, vermilion, ink, 3), B(1.5, height * 0.55, width - 7, height * 0.35, 1, vermilionShade), C(3, height / 2, height * 0.5 + 2, cream, ink, 3));
});

/** Somebody's name, painted on what they stand on. */
export const Block = memo(function Block({ id, name, width, height, size }: { id: string; name: string; width: number; height: number; size: number }) {
  const { band, edge } = personTones(id);
  const under = Math.max(4, Math.min(9, height * 0.12));
  return picture(width, height, null, B(1.75, 1.75, width - 3.5, height - 3.5, 7, edge, ink), B(3.5, 3.5, width - 7, height - 7 - under, 5, band), T(width / 2, (height - under) / 2 + size * 0.36, name, "numeral", size, ink, "middle"));
});

interface PosterProps {
  id: string;
  name: string;
  prompt: string;
  text: string;
  box: TrapLayout["poster"];
}

/** The card, hung on the machine: who reads it, then the sentence. */
export const Poster = memo(function Poster({ id, name, prompt, text, box }: PosterProps) {
  const { width, height, band } = box;
  const tones = personTones(id);
  const inner = width - 36;
  const lead = Math.max(SMALLEST, Math.min(30, height * 0.105));
  const room = height - band - lead * 1.3 - 24;
  const words = sentence(text, "title", inner, room, Math.min(58, height * 0.2), SMALLEST);
  const top = band + 12 + Math.max(0, (room - words.height) * 0.42);
  const size = fitSize(name, "numeral", band * 0.76, width - 80);
  const leadSize = fitSize(prompt, "title", lead, inner);
  return picture(
    width,
    height,
    null,
    B(1.75, 1.75, width - 3.5, height - 3.5, 7, cream, ink),
    B(1.75, 1.75, width - 3.5, band, 7, tones.edge, ink),
    B(3.5, 3.5, width - 7, band - 8, 5, tones.band),
    C(14, 14, 2.6, ink),
    C(width - 14, 14, 2.6, ink),
    T(width / 2, band * 0.47 + size * 0.36, name, "numeral", size, ink, "middle"),
    T(18, top + leadSize * 0.86, prompt, "title", leadSize, red),
    ...words.lines.map((line, i) => T(18, top + lead * 1.25 + words.size * 0.84 + i * words.pitch, line, "title", words.size, ink)),
  );
});

/** A door each: shut for whoever never owned up, hanging open for whoever did the most. */
export const DOOR_ON_SHELF: ShelfObject = {
  wide: 1.62,
  tall: 1.02,
  draw: ({ name, count, tones, hot, unit }) => {
    const k = (unit / 100) * 0.7;
    const size = Math.max(13 / k, fitSize(name, "numeral", 60, 168));
    const digits = fitSize(count, "numeral", 40, 60);
    const block = (): React.ReactElement => all(B(-98, -37, 196, 74, 7, tones.edge, ink), B(-96, -35, 192, 60, 5, tones.band), T(0, -4 + size * 0.36, name, "numeral", size, ink, "middle"));
    const flap = (): React.ReactElement => all(B(0, 0, 206, 13, 3, vermilion, ink, 3), C(3, 6.5, 8, cream, ink, 3));
    return pictureAt(
      k,
      [-118, -146, 240, 150],
      B(-113, -114, 226, 112, 5, IRON, ink),
      B(-110, -111, 7, 106, 1, IRON_LIT),
      B(-102, -104, 206, 92, 4, HOLE, ink, 3),
      hot ? all(G("translate(-100 -30) rotate(72)", B(0, 0, 44, 13, 3, vermilion, ink, 3), C(3, 6.5, 8, cream, ink, 3)), G("translate(4 -46) rotate(12)", block())) : all(G("translate(-103 -24)", flap()), G("translate(0 -62)", block())),
      G("translate(84 -112)", B(-30, -22, 60, 44, 5, cream, ink, 3), T(0, digits * 0.36, count, "numeral", digits, red, "middle")),
    );
  },
};
