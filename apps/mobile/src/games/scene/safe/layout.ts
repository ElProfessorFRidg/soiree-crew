import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { doors, type Cell } from "../never/layout";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A safe and what is in it, from its own top left corner. Its feet come out under `height`. */
export interface SafeSize {
  width: number;
  height: number;
  k: number;
  /** The plate with the name. */
  band: Box;
  hole: Box;
  /** A little larger than the hole. */
  door: Box;
  /** On the door: low, or on the right, so that the finger that turns it is never on the word. */
  wheel: { x: number; y: number; r: number };
  dial: { x: number; y: number; r: number } | null;
  /** In the hole. */
  card: Box;
}

export const FEET = 20;

export function safeSize(width: number, height: number): SafeSize {
  const k = Math.min(1.6, width / 330, height / 250);
  const rim = 16 * k;
  const band = { x: rim, y: rim, width: width - 2 * rim, height: Math.min(104 * k, height * 0.27) };
  const y = rim + band.height + 13 * k;
  const hole = { x: 24 * k, y, width: width - 48 * k, height: height - y - 24 * k };
  const door = { x: hole.x - 4 * k, y: hole.y - 4 * k, width: hole.width + 8 * k, height: hole.height + 8 * k };
  const flat = hole.width > hole.height * 1.45;
  if (flat) {
    const r = Math.min(door.height * 0.42, door.width * 0.19);
    return { width, height, k, band, hole, door, wheel: { x: door.width - r - 20 * k, y: door.height / 2, r }, dial: null, card: { x: hole.width * 0.04, y: hole.height * 0.09, width: hole.width * 0.6, height: hole.height * 0.8 } };
  }
  const r = Math.min(door.width * 0.3, door.height * 0.27);
  const wheel = { x: door.width / 2, y: door.height - r - 20 * k, r };
  const card = { x: hole.width * 0.06, y: hole.height * 0.06, width: hole.width * 0.88, height: Math.min(178 * k, wheel.y - r * 0.42 - hole.height * 0.06 - 4) };
  const over = wheel.y - r - 14 * k;
  return { width, height, k, band, hole, door, wheel, dial: over > 64 * k ? { x: door.width / 2, y: 10 * k + over / 2, r: Math.min(34 * k, over * 0.42) } : null, card };
}

export interface LookLayout {
  title: Box;
  safe: Box;
  size: SafeSize;
  /** The line on which it stands. */
  floor: number;
}

/** Whose turn it is to look: the sentence, then their safe. */
export function lookLayout(frame: SceneFrame): LookLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const floor = base - (wide ? 14 : low ? 22 : 40) * big;
  if (wide) {
    const across = Math.min(360, width * 0.44);
    const safe = { x: width * 0.74 - across / 2, y: head + 2, width: across, height: floor - 10 - head - 2 };
    return { title: { x: 28, y: head + 8, width: safe.x - 96, height: room - 24 }, safe, size: safeSize(safe.width, safe.height), floor };
  }
  const tall = (low ? 60 : 78) * big;
  const across = Math.min(width - (low ? 60 : 52), 348 * big);
  const top = head + tall + (low ? 4 : 12);
  const height = Math.min(floor - 6 - top, across * 1.4);
  const y = floor - 6 - height;
  // On a tall screen the sentence stays close to its safe.
  return { title: { x: 18, y: head + Math.max(0, (y - top) * 0.6), width: width - 36, height: tall }, safe: { x: (width - across) / 2, y, width: across, height }, size: safeSize(across, height), floor };
}

export interface WallLayout {
  /** The steel around the boxes. */
  body: Box;
  cells: Cell[];
}

/** One box per person in the vault. */
export function wallLayout(frame: SceneFrame, names: readonly string[]): WallLayout {
  const { width, head, base, wide, scale } = frame;
  const across = Math.min(width - 24, 720);
  const columns = wide ? (names.length <= 6 ? 3 : names.length <= 8 ? 4 : 5) : names.length <= 8 ? 2 : 3;
  const rows = Math.ceil(names.length / columns);
  const tall = Math.min(base - 10 - head - 6, rows * 210 * Math.max(1, scale) + 18);
  const body = { x: (width - across) / 2, y: head + 6 + (base - 10 - head - 6 - tall) / 2, width: across, height: tall };
  return { body, cells: doors({ x: body.x + 10, y: body.y + 10, width: body.width - 20, height: body.height - 20 }, names, scale, columns) };
}

/** The name of a box, over its door. */
export const boxBand = (height: number): number => Math.min(height * 0.46, 62);

export interface DialLayout {
  x: number;
  y: number;
  r: number;
  words: Box;
}

/** The lock of the vault, which is the clock, and what the table has to do. */
export function dialLayout(frame: SceneFrame): DialLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  if (wide) {
    const r = room / 2 - 16;
    return { x: width * 0.76, y: head + room / 2 + 4, r, words: { x: 28, y: head + 8, width: width * 0.76 - r - 64, height: room - 16 } };
  }
  const tall = (low ? 92 : 118) * big;
  const r = Math.min(width * 0.43, (room - tall - (low ? 40 : 64)) / 2, 300);
  const y = head + (low ? 18 : 30) + r + (room - tall - 2 * r - (low ? 40 : 64)) * 0.4;
  return { x: width / 2, y, r, words: { x: (width - Math.min(width - 44, 560)) / 2, y: y + r + (low ? 10 : 20), width: Math.min(width - 44, 560), height: Math.min(tall, base - y - r - (low ? 16 : 28)) } };
}

export interface ResultLayout {
  title: Box;
  safe: Box;
  size: SafeSize;
  /** The word: in the safe, or beside it when the slip leaves it no height. */
  card: Box;
  aside: boolean;
  floor: number;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** `paper`: about what the slip will take. */
export function resultLayout(frame: SceneFrame, paper: number): ResultLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const slipWidth = wide ? width * 0.42 - 14 : Math.min(width - 20, DOCK_WIDTH);
  const slip = { left: wide ? width * 0.58 : (width - slipWidth) / 2, width: slipWidth, bottom: height - base + 12, maxHeight: wide ? room - 20 : Math.max(paper, room * 0.3) };
  const across = wide ? width * 0.56 : width;
  const tall = (wide ? 74 : low ? 76 : 100) * big;
  const title = { x: 14, y: head + 2, width: across - 28, height: tall };
  const top = head + tall + 8;
  const under = wide || paper === 0 ? base - 34 : base - 12 - paper + 2;
  const free = Math.max(96, under - FEET * 0.6 - top);
  const aside = free < 226 * big;
  const safeWidth = aside ? Math.min(across * 0.48, free * 1.2) : Math.min(across - 52, 348 * big, free * 1.06);
  const safeHeight = Math.min(free, safeWidth * (aside ? 1.02 : 1.24));
  const size = safeSize(safeWidth, safeHeight);
  const cardWidth = Math.min(across * 0.42, 210 * big);
  const x = aside ? (across - safeWidth - cardWidth - 18) / 2 : (across - safeWidth) / 2;
  const y = top + (free - safeHeight) * 0.6;
  const cardHeight = Math.min(safeHeight * 0.8, 130 * big);
  const card = aside
    ? { x: x + safeWidth + 18, y: y + (safeHeight - cardHeight) / 2, width: cardWidth, height: cardHeight }
    : { x: x + size.hole.x + size.hole.width * 0.07, y: y + size.hole.y + size.hole.height * 0.08, width: size.hole.width * 0.86, height: Math.min(size.hole.height * 0.72, 150 * big) };
  return { title, safe: { x, y, width: safeWidth, height: safeHeight }, size, card, aside, floor: y + safeHeight + 4, slip };
}
