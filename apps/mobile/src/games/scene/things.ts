import type { ReactElement } from "react";
import { paint } from "./colours";
import { all, B, C, G, P } from "./draw";
import { f1 } from "./shapes";

// Small objects that mean the same thing in every game. Each is drawn around its own middle.

const { ink, cream, amber, coral, vermilion, red } = paint;
export const STEEL = "#26312F";
const STEEL_LIT = "#4B5F5A";

/** A glass, `w` wide: sips to give, or received. */
export const tumbler = (w: number): ReactElement => {
  const h = w * 1.12;
  const shape = `M${f1(-w / 2)} ${f1(-h / 2)}L${f1(w / 2)} ${f1(-h / 2)}L${f1(w * 0.37)} ${f1(h / 2)}L${f1(-w * 0.37)} ${f1(h / 2)}Z`;
  return all(
    P(shape, cream, ink, 3),
    P(`M${f1(-w * 0.435)} ${f1(-h * 0.16)}L${f1(w * 0.435)} ${f1(-h * 0.16)}L${f1(w * 0.34)} ${f1(h * 0.42)}L${f1(-w * 0.34)} ${f1(h * 0.42)}Z`, amber),
    P(`M${f1(w * 0.12)} ${f1(-h * 0.16)}L${f1(w * 0.435)} ${f1(-h * 0.16)}L${f1(w * 0.34)} ${f1(h * 0.42)}L${f1(w * 0.1)} ${f1(h * 0.42)}Z`, "#CF8E1D"),
    P(shape, null, ink, 3),
  );
};

/** A small paper: a forfeit, for whoever takes no alcohol. */
export const chit = (w: number): ReactElement =>
  all(B(-w * 0.4, -w * 0.52, w * 0.8, w * 1.04, 2, cream, ink, 3), P(`M${f1(-w * 0.2)} ${f1(-w * 0.2)}H${f1(w * 0.2)}M${f1(-w * 0.2)} ${f1(w * 0.04)}H${f1(w * 0.2)}M${f1(-w * 0.2)} ${f1(w * 0.28)}H${f1(w * 0.05)}`, null, red, 3));

/** A mine seen from afar: eight stubs, a body, a glint. */
export const smallMine = (r: number): ReactElement =>
  all(...Array.from({ length: 8 }, (_, i) => G(`rotate(${i * 45})`, B(-r * 0.17, -r * 1.5, r * 0.34, r * 0.7, r * 0.12, ink), B(-r * 0.17, -r * 1.5, r * 0.34, r * 0.3, r * 0.12, vermilion))), C(0, 0, r, ink), C(-r * 0.32, -r * 0.34, r * 0.24, cream));

/** One horn of a mine of radius `r`, at `degrees` from the top. */
export const horn = (r: number, degrees: number, flat?: string): ReactElement => {
  const tip = `L${f1(-r * 0.15)} ${f1(-r * 1.36)}Q0 ${f1(-r * 1.52)} ${f1(r * 0.15)} ${f1(-r * 1.36)}`;
  return G(
    `rotate(${f1(degrees)})`,
    P(`M${f1(-r * 0.24)} ${f1(-r * 0.86)}${tip}L${f1(r * 0.24)} ${f1(-r * 0.86)}Z`, flat ?? STEEL, ink),
    flat ? null : P(`M${f1(-r * 0.17)} ${f1(-r * 1.2)}${tip}L${f1(r * 0.17)} ${f1(-r * 1.2)}Z`, coral, ink),
  );
};

/** The light on the top of a round shell. */
export const sheen = (r: number): ReactElement =>
  P(`M${f1(-r * 0.72)} ${f1(-r * 0.62)}A${f1(r * 0.95)} ${f1(r * 0.95)} 0 0 1 ${f1(r * 0.62)} ${f1(-r * 0.72)}A${f1(r * 1.05)} ${f1(r * 1.05)} 0 0 0 ${f1(-r * 0.72)} ${f1(-r * 0.62)}Z`, STEEL_LIT);

const RIM = [[-1, -0.02], [-0.8, -0.2], [-0.62, 0.02], [-0.38, -0.14], [-0.14, 0.1], [0.1, -0.1], [0.34, 0.08], [0.56, -0.16], [0.78, 0.02], [1, -0.06]] as const;
const BACK = [[-0.97, -0.05], [-0.86, -0.42], [-0.6, -0.3], [-0.4, -0.58], [-0.1, -0.36], [0.16, -0.62], [0.42, -0.34], [0.68, -0.5], [0.86, -0.26], [0.98, -0.05]] as const;
const HOT = [[-0.74, 0.2], [-0.6, -0.24], [-0.42, -0.02], [-0.24, -0.46], [-0.04, -0.12], [0.18, -0.5], [0.34, -0.08], [0.58, -0.34], [0.74, 0.2]] as const;
const HOTTER = [[-0.5, 0.2], [-0.36, -0.08], [-0.2, 0.04], [-0.06, -0.24], [0.12, 0.02], [0.26, -0.22], [0.46, 0.2]] as const;

/** What stays of a mine: its lower half, open and still hot. */
export function wreck(r: number, horns: readonly number[] = [112, -122]): ReactElement {
  const line = (points: readonly (readonly [number, number])[], sx = r, sy = r, dy = 0) => points.map(([x, y]) => `${f1(x * sx)} ${f1(y * sy + dy)}`).join("L");
  const lip = r * 0.985;
  const shell = `M${line(RIM, lip)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(-lip)} ${f1(-0.02 * r)}Z`;
  return all(
    ...horns.map((a) => horn(r * 0.97, a)),
    P(`M${line(BACK)}L${f1(r * 0.8)} ${f1(r * 0.4)}L${f1(-r * 0.8)} ${f1(r * 0.4)}Z`, "#7C2A1C", ink),
    P(`M${line(HOT)}Z`, coral),
    P(`M${line(HOTTER)}Z`, amber),
    P(shell, STEEL, ink),
    P(`M${line(RIM, lip)}L${line([...RIM].reverse(), lip * 0.97, r, r * 0.13)}Z`, amber),
    P(`M${line(RIM, lip)}`, null, ink),
    P(`M${f1(-r * 0.8)} ${f1(r * 0.22)}A${f1(r * 0.84)} ${f1(r * 0.84)} 0 0 0 ${f1(-r * 0.34)} ${f1(r * 0.77)}`, null, STEEL_LIT, r * 0.12),
    P(shell, null, ink),
  );
}
