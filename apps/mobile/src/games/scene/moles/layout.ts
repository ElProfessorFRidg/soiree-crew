import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { doors, type Cell } from "../never/layout";
import { clamp } from "../shapes";

/** A helmet is drawn 300 wide, around the middle of its brim. */
export const HELMET = { width: 300, shell: 150, lens: 158, lamp: 46, top: 210, brim: 24 } as const;

export interface Disc {
  x: number;
  y: number;
  rx: number;
  ry: number;
}
export interface Spot {
  /** Middle of the brim. */
  x: number;
  y: number;
  k: number;
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where the light of a lamp touches the edge of its disc: the two tangents from the lens. */
export function tangents({ x, y, rx, ry }: Disc, from: { x: number; y: number }): readonly [readonly [number, number], readonly [number, number]] {
  const [px, py] = [(from.x - x) / rx, (from.y - y) / ry];
  const middle = Math.atan2(py, px);
  const open = Math.acos(Math.min(1, 1 / Math.max(1.0001, Math.hypot(px, py))));
  const at = (a: number) => [x + rx * Math.cos(a), y + ry * Math.sin(a)] as const;
  return [at(middle - open), at(middle + open)];
}
export const lensOf = ({ x, y, k }: Spot) => ({ x, y: y - HELMET.lens * k });

export interface LookLayout {
  disc: Disc;
  /** The word in the light, the sentence when it is dark. */
  words: Box;
  helmet: Spot;
  /** Top of the molehill. */
  mound: number;
}

/** The finger is on the helmet, the word is above it, in the light of the lamp. */
export function lookLayout(frame: SceneFrame): LookLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  if (wide) {
    const mound = base - 34;
    const k = Math.min(1, (mound - head) / 222);
    const disc = { x: width * 0.29, y: head + room * 0.44, rx: Math.min(width * 0.26, 260), ry: room * 0.4 };
    return { disc, words: inDisc(disc), helmet: { x: width * 0.76, y: mound, k }, mound };
  }
  const mound = base - (low ? 58 : 84) * big;
  const ry = (low ? 84 : 106) * big;
  const disc = { x: width / 2, y: head + ry + 4, rx: Math.min(width / 2 - 10, 200 * big), ry };
  const k = Math.min((width * 0.82) / 300, 1.06 * big, (mound - disc.y - ry * 0.7) / HELMET.top);
  return { disc, words: inDisc(disc), helmet: { x: width / 2, y: mound, k }, mound };
}

/** The largest calm box in an ellipse. */
export const inDisc = ({ x, y, rx, ry }: Disc): Box => ({ x: x - rx * 0.8, y: y - ry * 0.62, width: rx * 1.6, height: ry * 1.24 });

export interface TalkLayout {
  words: Box;
  carrot: { x: number; top: number; width: number; height: number };
  /** The line of the earth. */
  soil: number;
  /** How far the carrot goes before it is gone. */
  sink: number;
  figure: { x: number; y: number; size: number };
}

/** Leaves stand over the carrot by this much of its width. */
export const LEAVES = 0.68;

export function talkLayout(frame: SceneFrame, timed: boolean): TalkLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const soil = base - (wide ? 30 : low ? 54 : 80) * big;
  if (wide) {
    const across = 92;
    const height = soil - head - across * LEAVES - 6 + 34;
    return { words: { x: 28, y: head + 8, width: width * 0.46, height: room - 40 }, carrot: { x: width * 0.8, top: soil + 34 - height, width: across, height }, soil, sink: height + across * LEAVES + 10, figure: { x: width * 0.63, y: head + room * 0.42, size: 104 } };
  }
  const text = { x: (width - Math.min(width - 40, 560)) / 2, y: head + 4, width: Math.min(width - 40, 560), height: (low ? 88 : 112) * big };
  const across = (low ? 122 : 148) * big;
  const height = clamp(soil + 46 * big - (text.y + text.height + 10) - across * LEAVES, 100, 320 * big);
  return {
    words: text,
    carrot: { x: timed ? width * 0.69 : width / 2, top: soil + 46 * big - height, width: across, height },
    soil,
    sink: height + across * LEAVES,
    figure: { x: width * 0.235, y: (text.y + text.height + soil) / 2, size: Math.min(150 * big, width * 0.34) },
  };
}

export interface GardenLayout {
  /** Top of the grass. */
  grass: number;
  cells: Cell[];
  /** The sign and the hill, in a cell. */
  plank: number;
  sign: number;
  hill: number;
  /** Lying across the top of the grass, when there is a sky to lie against. */
  shovel: { x: number; y: number; k: number } | null;
}

/** A molehill and a sign each. */
export function gardenLayout(frame: SceneFrame, names: readonly string[]): GardenLayout {
  const { width, head, base, low, wide, scale } = frame;
  const across = Math.min(width - 16, 720);
  const columns = wide ? (names.length <= 6 ? 3 : names.length <= 8 ? 4 : 5) : names.length <= 8 ? 2 : 3;
  const rows = Math.ceil(names.length / columns);
  const sky = wide ? 20 : Math.min((low ? 58 : 84) * Math.max(1, scale), Math.max(34, base - head - rows * 74));
  const tall = Math.min(base - 8 - head - sky, rows * 176 * Math.max(1, scale));
  const grass = head + sky;
  const cells = doors({ x: (width - across) / 2, y: grass + (base - 8 - grass - tall) * 0.4, width: across, height: tall }, names, scale, columns);
  const each = cells[0]?.height ?? 80;
  const hill = Math.min(each * 0.44, 74 * Math.max(1, scale));
  return { grass, cells, hill, plank: 190 * Math.max(1, scale), sign: Math.min(each - hill + 2, 78 * Math.max(1, scale)), shovel: sky < 44 ? null : { x: width * 0.14, y: grass + 40, k: Math.min((low ? 0.62 : 0.76) * Math.max(1, scale), (sky + 30) / 118) } };
}

/** Somebody's name on a sign of the garden. */
export const signName = (name: string, cell: Cell, sign: number): number => Math.min(sign * 0.76, (cell.width - 26) / Math.max(0.01, textWidth(name, "numeral", 1)));

export interface DigLayout {
  disc: Disc;
  words: Box;
  helmets: Spot[];
  mound: number;
  /** Where the shovel bites, and who was accused stands. */
  middle: number;
  /** Of the side that has the drawing, when the slip is beside it. */
  across: number;
  sign: Box;
  boot: { x: number; y: number; k: number };
  /** The two words of the round. */
  note: Box | null;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** `paper`: about what the slip will take. `two`: the round is over and both moles are out. */
export function digLayout(frame: SceneFrame, paper: number, two: boolean): DigLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const slipWidth = wide ? width * 0.42 - 14 : Math.min(width - 20, DOCK_WIDTH);
  const slip = { left: wide ? width * 0.58 : (width - slipWidth) / 2, width: slipWidth, bottom: height - base + 12, maxHeight: wide ? room - 20 : Math.max(paper, room * 0.3) };
  const across = wide ? width * 0.57 : width;
  const top = head + 2;
  const over = wide || paper === 0 ? base - 8 : base - 12 - paper - 8;
  const noteHeight = (wide ? 56 : low ? 62 : 74) * big;
  const note = two ? { x: wide ? 14 : slip.left, y: over - noteHeight, width: wide ? across - 28 : slipWidth, height: noteHeight } : null;
  const mound = (note ? note.y : over) - (wide ? 22 : low ? 30 : 44) * big;
  const middle = across / 2;
  const free = mound - top;
  // The light over the lamps: what the helmets leave, at least a third.
  const widest = two ? (across - 16) / 2.06 : across * 0.74;
  const k = Math.min(widest / 300, 1.02 * big, (free * (two ? 0.55 : 0.6)) / HELMET.top);
  const ry = clamp((free - HELMET.top * k * 0.86) / 2, 30, 104 * big);
  const disc = { x: middle, y: top + ry, rx: Math.min(across / 2 - 8, 200 * big), ry };
  const apart = 150 * k * 1.03;
  const helmets = two ? [{ x: middle - apart, y: mound, k }, { x: middle + apart, y: mound, k }] : [{ x: middle, y: mound - 4, k }];
  const sign = { x: across * 0.07, y: 0, width: Math.min(across * 0.46, 210 * big), height: (wide ? 54 : low ? 62 : 78) * big };
  sign.y = mound - sign.height - (wide ? 34 : low ? 42 : 62) * big;
  return {
    disc,
    words: inDisc(disc),
    helmets,
    mound,
    middle,
    across,
    sign,
    boot: { x: across * 0.63, y: mound + 22 * big, k: Math.min(1.16 * big, (free * 0.56) / 180) },
    note,
    slip,
  };
}
