import { f1, polyline, type Point } from "./shapes";

/** Point at `degrees` clockwise from the top, `r` away from the centre. */
export const polar = (degrees: number, r: number): Point => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
};
const at = (p: Point) => `${f1(p[0])} ${f1(p[1])}`;
export const closed = (points: readonly Point[]): string => polyline(points, true);
export const wedge = (a: number, b: number, r: number): string => `M0 0L${at(polar(a, r))}A${f1(r)} ${f1(r)} 0 ${b - a > 180 ? 1 : 0} 1 ${at(polar(b, r))}Z`;
/** Slice of a ring, between two angles and two radii. */
export const ring = (a: number, b: number, outer: number, inner: number): string =>
  `M${at(polar(a, outer))}A${f1(outer)} ${f1(outer)} 0 ${b - a > 180 ? 1 : 0} 1 ${at(polar(b, outer))}L${at(polar(b, inner))}A${f1(inner)} ${f1(inner)} 0 ${b - a > 180 ? 1 : 0} 0 ${at(polar(a, inner))}Z`;

const JOINED = /[\u0300-\u036f\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/u;
/** What is written as one sign: a letter with its accent, an emoji with what is glued to it. */
export function signs(text: string): string[] {
  const out: string[] = [];
  let glued = false;
  for (const char of text.normalize("NFC")) {
    if (out.length > 0 && (glued || JOINED.test(char))) out[out.length - 1] += char;
    else out.push(char);
    glued = char === "\u200d";
  }
  return out;
}
