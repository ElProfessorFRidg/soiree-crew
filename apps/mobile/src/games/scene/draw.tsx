import { createElement, Fragment, type ReactElement, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, G as SvgGroup, Path, Rect, Text as SvgText } from "react-native-svg";
import { paint } from "./colours";
import { FONT, textWidth, type Face } from "./metrics";
import { signs } from "./arcs";
import { f1 } from "./shapes";

// The pen of the game scenes: flat shapes with one ink outline, written one line each. Children are given one by
// one, never as a list, so a drawing of forty shapes needs no keys.

/** The one outline of every object. */
export const OUT = 3.5;

const outline = (stroke: string | undefined, strokeWidth: number) => (stroke ? { stroke, strokeWidth, strokeLinejoin: "round", strokeLinecap: "round" } as const : null);

export const P = (d: string, fill: string | null, stroke?: string, width = OUT): ReactElement => createElement(Path, { d, fill: fill ?? "none", ...outline(stroke, width) });
export const B = (x: number, y: number, width: number, height: number, r: number, fill: string | null, stroke?: string, strokeWidth = OUT): ReactElement =>
  createElement(Rect, { x, y, width, height, rx: r, ry: r, fill: fill ?? "none", ...outline(stroke, strokeWidth) });
export const C = (cx: number, cy: number, r: number, fill: string | null, stroke?: string, width = OUT): ReactElement => createElement(Circle, { cx, cy, r, fill: fill ?? "none", ...outline(stroke, width) });
export const T = (x: number, y: number, text: string, face: Face, fontSize: number, fill: string = paint.ink, textAnchor: "start" | "middle" | "end" = "start"): ReactElement =>
  createElement(SvgText, { x, y, fontFamily: FONT[face], fontSize, fill, textAnchor }, text);
/** Letters with an outline all around them, for a shout over a drawing. */
export const Shout = (x: number, y: number, text: string, size: number, fill: string = paint.cream): ReactElement =>
  all(
    createElement(SvgText, { x, y, fontFamily: FONT.numeral, fontSize: size, fill: paint.ink, stroke: paint.ink, strokeWidth: size * 0.1, strokeLinejoin: "round", textAnchor: "middle" }, text),
    T(x, y, text, "numeral", size, fill, "middle"),
  );
export const G = (transform: string, ...children: ReactNode[]): ReactElement => createElement(SvgGroup, { transform }, ...children);
export const all = (...children: ReactNode[]): ReactElement => createElement(Fragment, null, ...children);

/** A picture of `width` by `height` that shows the part [x, y, w, h] of its own space. */
export const picture = (width: number, height: number, box: readonly [number, number, number, number] | null, ...children: ReactNode[]): ReactElement =>
  createElement(Svg, { width, height, viewBox: box ? box.map(f1).join(" ") : `0 0 ${f1(width)} ${f1(height)}`, style: { overflow: "visible" } }, ...children);

/** The same, laid with its own origin on the point where it is mounted. */
export const pictureAt = (scale: number, box: readonly [number, number, number, number], ...children: ReactNode[]): ReactElement =>
  createElement(View, { style: { position: "absolute", left: box[0] * scale, top: box[1] * scale }, pointerEvents: "none" }, picture(box[2] * scale, box[3] * scale, box, ...children));

/** A name along an arc, each letter upright on its own radius. The same on every platform, where a text path is not. */
export function arcText(text: string, size: number, radius: number, centre: number, fill: string = paint.ink): ReactElement {
  const letters = signs(text);
  const total = letters.reduce((sum, letter) => sum + textWidth(letter, "numeral", size), 0);
  let x = -total / 2;
  return all(
    ...letters.map((letter) => {
      const width = textWidth(letter, "numeral", size);
      const degrees = centre + (((x + width / 2) / (radius + size * 0.3)) * 180) / Math.PI;
      x += width;
      return G(`rotate(${degrees.toFixed(2)}) translate(0 ${f1(-radius)})`, T(0, 0, letter, "numeral", size, fill, "middle"));
    }),
  );
}
