import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { clamp } from "../shapes";

const GAP = 8;
/** The question over the names, when somebody gives. */
export const ASK = 38;

/** The rocket in its own units, around the middle of its hull: tip, hull under the lights, fins, flame. */
export const ROCKET = { tip: -190, hull: 60, fins: 170, flame: 240, half: 116 } as const;

export interface Tiles {
  columns: number;
  width: number;
  height: number;
  /** From the left of the screen, and from the top of the dock. */
  at: (i: number) => { x: number; y: number };
  dock: number;
}

export interface CrashLayout {
  tiles: Tiles;
  /** Top of the dock while the names are on it. */
  base: number;
  k: number;
  /** Middle of the hull: across, on its pad, once it has left it, and as high as it goes. */
  x: number;
  parked: number;
  low: number;
  high: number;
  /** The ground the pad stands on. */
  pad: number;
  tower: { x: number; width: number; top: number };
  plates: { x: number; y: number; width: number; height: number; pitch: number };
  /** The free side, left of the rocket. */
  side: number;
}

/** One tile per finger, two by two, the odd last one across: nobody looks for their name twice. */
export function crashTiles(frame: SceneFrame, seats: number, drunk: boolean): Tiles {
  const width = Math.min(frame.width, DOCK_WIDTH);
  const left = (frame.width - width) / 2;
  const columns = frame.wide ? Math.min(4, seats) : 2;
  const rows = Math.ceil(seats / columns);
  const tall = (drunk ? [120, 108, 92, 78] : [104, 96, 78, 66])[Math.min(rows, 4) - 1]!;
  const height = frame.wide ? (rows === 1 ? 72 : 54) : Math.max(64, (frame.low ? tall - 12 : tall) * Math.min(1.25, Math.max(1, frame.scale)));
  const cell = (width - 32 - (columns - 1) * GAP) / columns;
  return {
    columns,
    width: cell,
    height,
    at: (i) => ({ x: left + 16 + (i % columns) * (cell + GAP), y: frame.padding + Math.floor(i / columns) * (height + GAP) }),
    dock: frame.padding + rows * (height + GAP) - GAP + 12 + frame.bottom,
  };
}

/** The last one of an odd number takes its whole line. */
export const tileWidth = (tiles: Tiles, i: number, seats: number): number => (tiles.columns === 2 && seats % 2 === 1 && i === seats - 1 ? tiles.width * 2 + GAP : tiles.width);

export const tileUnder = (layout: CrashLayout, seats: number, x: number, y: number): number =>
  Array.from({ length: seats }, (_, i) => i).findIndex((i) => {
    const at = layout.tiles.at(i);
    // A finger between two tiles is for the nearer one.
    const reach = GAP / 2;
    return x >= at.x - reach && x <= at.x + tileWidth(layout.tiles, i, seats) + reach && y >= layout.base + at.y - reach && y <= layout.base + at.y + layout.tiles.height + reach;
  });

export function crashLayout(frame: SceneFrame, seats: number, drunk: boolean): CrashLayout {
  const { width, height, head } = frame;
  const tiles = crashTiles(frame, seats, drunk);
  const base = height - tiles.dock;
  const room = base - head;
  const k = Math.min(1.12 * Math.max(1, frame.scale), room / 440, (width * 0.6) / 232);
  const x = width * (frame.wide || width >= 600 ? 0.6 : 0.65);
  const pad = frame.base - 40 * Math.max(0.6, Math.min(1, frame.scale));
  const free = x - ROCKET.half * k - 20;
  const plateWidth = Math.min(210, free - 14);
  const top = head + 22;
  const pitch = Math.min(58 * Math.max(1, frame.scale), (pad - 20 - top) / seats);
  return {
    tiles,
    base,
    k,
    x,
    parked: pad - ROCKET.fins * k,
    low: Math.min(pad - ROCKET.fins * k, base - ROCKET.hull * k - 4),
    high: head + 6 - ROCKET.tip * k,
    pad,
    tower: { x: 16 + plateWidth * 0.3, width: plateWidth * 0.4, top: top - 14 },
    plates: { x: 16, y: top, width: plateWidth, height: Math.max(20, pitch - 6), pitch },
    side: free,
  };
}

/** How far up the rocket is, 0 to 1. Only the time says it, never the point where it will burst. */
export const climb = (ms: number, capMs: number): number => 1 - Math.exp(-Math.max(0, ms) / (capMs * 0.85));

export const hullAt = (layout: CrashLayout, ms: number, capMs: number): number => layout.low + (layout.high - layout.low) * climb(ms, capMs);

/** About what the paper will take: the words over it are sized before it is laid out. */
export function paperHeight(payers: number, crowd: number, big: boolean, most: number): number {
  const row = big ? 82 : 70;
  const rows = crowd >= 3 && payers >= 4 ? 158 + Math.ceil(crowd / 4) * 32 + (payers - crowd) * row : payers * row;
  return payers === 0 ? 0 : Math.min(most, rows + 14);
}

export interface BigWords {
  size: number;
  lines: string[];
  /** From one line to the next. */
  pitch: number;
}

/** A shout as big as its box allows, on as many lines as that takes. */
export function bigWords(text: string, width: number, height: number, largest: number, most = 3): BigWords {
  const words = text.split(" ");
  let best: BigWords = { size: 0, lines: [text], pitch: 0 };
  // Every way to cut a few words in at most `most` lines.
  const cut = (from: number, lines: string[]) => {
    if (from === words.length) {
      const widest = Math.max(...lines.map((line) => textWidth(line, "numeral", 1)));
      const size = clamp(Math.min(width / widest, height / (lines.length * 0.92)), 0, largest);
      if (size > best.size + 0.5) best = { size, lines, pitch: size * 0.92 };
      return;
    }
    if (lines.length === most) return;
    for (let to = from + 1; to <= words.length; to++) cut(to, [...lines, words.slice(from, to).join(" ")]);
  };
  cut(0, []);
  return best;
}
