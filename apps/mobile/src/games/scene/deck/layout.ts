import type { BigDeckKind } from "@crew/games";
import type { SceneFrame } from "../frame";
import { fitSize, textWidth, wrapText } from "../metrics";
import { seeded, type Point } from "../shapes";

/** Where the table with its cards stands: middle of the card, and how big. */
export interface Place {
  x: number;
  y: number;
  s: number;
}

export interface DeckLayout {
  card: { width: number; height: number; radius: number };
  /** Of a full deck, seen from the side. */
  thick: number;
  /** The rule everybody plays under. */
  strip: { x: number; y: number; width: number; height: number; size: number };
  /** On a small screen the rule leaves while a lot of names are up. */
  stripLeaves: boolean;
  home: Place;
  /** While names are picked: smaller, above them. */
  picking: Place;
  /** While somebody pays: above a paper of that height. */
  paying: (paper: number) => Place;
  names: { x: number; y: number; width: number; title: number; columns: number; board: { width: number; height: number } };
  slip: { left: number; width: number; bottom: number; maxHeight: number };
  /** The text of a card is read aloud, across a table: never smaller than this. */
  readable: number;
  scale: number;
  /** Room above the card for it to rise into while it turns over. */
  lift: number;
}

const GAP = 8;
const TITLE = 34;

/** The rule in force, and what its button says. */
export interface Rule {
  text: string;
  button: string;
}

export const RULE_EDGE = 15;
export const RULE_LINE = 1.14;
export const ruleButton = (drunk: boolean, low: boolean): number => (drunk && !low ? 20 : 17);

/** A rule is read whole or it is no rule: the strip grows with it, the text never goes under what can be read. */
function ruleStrip({ text, button }: Rule, width: number, usual: number, drunk: boolean, low: boolean): { height: number; size: number } {
  const room = width - RULE_EDGE - textWidth(button, "bold", ruleButton(drunk, low)) - 60;
  const tall = (size: number) => wrapText(text, "bold", size, room).length * size * RULE_LINE;
  const least = drunk ? (low ? 16 : 17) : 15;
  for (let size = drunk ? 22 : 20; size > least; size--) if (tall(size) <= usual - 18) return { height: usual, size };
  return { height: Math.max(usual, Math.ceil(tall(least)) + 24), size: least };
}

export function deckLayout(frame: SceneFrame, drunk: boolean, rule: Rule | null, seats: number): DeckLayout {
  const { width, height, head, base, room, low, wide } = frame;
  const scale = Math.max(1, frame.scale);
  const readable = ((width >= 388 && !wide ? 20 : 18) + (drunk ? 2 : 0)) * scale;
  const ruled = rule !== null;
  const usual = wide ? 54 : drunk ? 76 : low ? 58 : 62 * Math.min(1.3, scale);
  const board = drunk ? 64 : low ? 46 : 58 * Math.min(1.4, scale);
  if (wide) {
    const thick = 12;
    const tall = room - thick - 30;
    const across = Math.min(width * 0.46, tall * 1.55);
    const left = 24 + across / 2;
    const x = left + across / 2 + 34;
    const side = width - x - 16;
    const { height: stripHeight, size } = rule ? ruleStrip(rule, side, usual, drunk, low) : { height: usual, size: 16 };
    const columns = seats > 6 ? 4 : seats === 2 || seats === 4 ? 2 : 3;
    const rows = Math.ceil(seats / columns);
    const stripLeaves = rows > 2 || (rows > 1 && stripHeight > usual);
    const kept = ruled && !stripLeaves ? stripHeight + 6 : 0;
    const each = Math.min(52, (room - kept - TITLE - 8) / rows - GAP);
    const trayTop = base - rows * (each + GAP) - TITLE - 2;
    const at = { x: left, y: head + 10 + tall / 2, s: 1 };
    return {
      card: { width: across, height: tall, radius: 16 },
      thick,
      strip: { x, y: head + 4, width: side, height: stripHeight - 6, size },
      stripLeaves,
      home: ruled ? at : { ...at, x: width / 2 },
      picking: at,
      paying: () => at,
      names: { x, y: trayTop, width: side, title: TITLE, columns, board: { width: (side - (columns - 1) * GAP) / columns, height: each } },
      slip: { left: x, width: side, bottom: height - base + 8, maxHeight: room - (ruled ? stripHeight + 8 : 0) - 16 },
      readable,
      scale: 0.8,
      lift: 6,
    };
  }
  const sides = Math.max(12, (width - 760) / 2);
  const tableWidth = width - 2 * sides;
  const { height: stripHeight, size } = rule ? ruleStrip(rule, tableWidth, usual, drunk, low) : { height: usual, size: 16 };
  const strip = ruled ? stripHeight : 0;
  const thick = (low ? 22 : 38) * Math.min(1.3, scale);
  const free = room - strip - 18;
  const tall = Math.min(free - thick - 26, (width - 52) * 1.5);
  const across = Math.min(width - 52, tall * 0.8);
  const y = head + strip + 21 + tall / 2 + (free - tall - thick - 26) / 2;
  const columns = seats === 2 || seats === 4 ? 2 : 3;
  const rows = Math.ceil(seats / columns);
  const title = TITLE * Math.min(1.4, scale);
  const stripLeaves = ruled && rows > 1 && (stripHeight > usual || (low && rows > 2));
  const kept = stripLeaves ? 0 : strip;
  const each = Math.min(rows > 2 && !drunk && !low ? 50 * Math.min(1.4, scale) : board, (room - kept - title - 150 * scale) / rows - GAP);
  const tray = rows * (each + GAP) + title;
  const small = Math.min(1, (room - kept - tray - 20) / (tall + thick + 22));
  const slip = Math.min(620, width - 24);
  const under = height - base + 7;
  return {
    card: { width: across, height: tall, radius: 20 * Math.min(1.4, scale) },
    thick,
    strip: { x: sides, y: head + 4, width: tableWidth, height: stripHeight - 6, size },
    stripLeaves,
    home: { x: width / 2, y, s: 1 },
    picking: { x: width / 2, y: head + kept + 8 + ((tall + 18) * small) / 2, s: small },
    paying: (paper) => {
      const top = head + strip + 8;
      const s = Math.min(1, (base - 15 - paper - top) / (tall + thick + 24));
      // Under a long list the card is a reminder: cut by the paper rather than too small to know.
      const kept = s < 0.45 ? 0.62 : s;
      return kept === 1 ? { x: width / 2, y, s: 1 } : { x: width / 2, y: top + 4 + ((tall + 14) * kept) / 2, s: kept };
    },
    names: { x: sides, y: base - tray - 4, width: tableWidth, title, columns, board: { width: (tableWidth - (columns - 1) * GAP) / columns, height: each } },
    slip: { left: (width - slip) / 2, width: slip, bottom: under, maxHeight: room - strip - (low ? 110 : 150) },
    readable,
    scale,
    lift: Math.max(0, Math.min(22, y - tall / 2 - head - strip - tall * 0.03 - 20)),
  };
}

export const boardAt = ({ names }: DeckLayout, i: number): { x: number; y: number } => ({
  x: names.x + (i % names.columns) * (names.board.width + GAP),
  y: names.y + names.title + Math.floor(i / names.columns) * (names.board.height + GAP),
});

export interface FaceText {
  name: { size: number; y: number };
  text: { size: number; lines: string[]; top: number; height: number };
  kind: { size: number };
  /** Whether the picture still has room, and whether it stands beside the kind instead of above it. */
  picture: boolean;
  beside: boolean;
}

export const MARGIN = 22;
export const LINE = 1.13;
const SIZES = [36, 34, 32, 30, 28, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15];

function setLargest(text: string, width: number, height: number, smallest: number, scale: number): { size: number; lines: string[]; height: number } {
  let last = { size: smallest, lines: [text], height: Infinity };
  for (const size of [...SIZES.map((s) => s * scale).filter((s) => s > smallest), smallest]) {
    const lines = wrapText(text, "title", size, width);
    if (lines.some((line) => textWidth(line, "title", size) > width)) continue;
    last = { size, lines, height: lines.length * size * LINE };
    if (last.height <= height) return last;
  }
  return last;
}

/** Name, text as large as it holds, picture, kind. The picture shrinks, then leaves, before the text gets hard to read. */
export function faceText(layout: DeckLayout, name: string, text: string, kind: string): FaceText {
  const { width, height } = layout.card;
  const { readable, scale } = layout;
  const kindSize = fitSize(kind, "numeral", Math.max(20, height * 0.1), width * 0.5);
  const floor = (n: number) => Math.min(readable, n * scale);
  let face: FaceText | null = null;
  for (const [named, room, smallest] of [
    [0.215, 0.42, Math.max(readable, 24 * scale)],
    [0.15, 0.26, readable],
    [0.15, 0, readable],
    [0.1, 0, readable],
    [0.1, 0, floor(15)],
  ] as const) {
    const size = fitSize(name, "numeral", height * named, width - 2 * MARGIN - 4);
    const y = MARGIN + size * 0.76;
    const top = y + height * (room ? 0.045 : 0.03);
    const most = height - top - (room ? height * room + 16 : kindSize * 0.86 + 18);
    const set = setLargest(text, width - 2 * MARGIN, most, smallest, scale);
    face = { name: { size, y }, text: { ...set, top }, kind: { size: kindSize }, picture: room > 0, beside: room !== 0.42 };
    if (set.height <= most) break;
  }
  return face!;
}

/** Straight to the names: nobody else is named by the card, and it stays readable once it has shrunk above them. */
export const namesAtOnce = (kind: BigDeckKind, otherId: string | null, layout: DeckLayout, face: FaceText): boolean =>
  (kind === "vote" || kind === "minigame") && otherId === null && face.text.size * layout.picking.s >= layout.readable;

/** Where a refused card tears, from top to bottom. */
export function tear(width: number, height: number): Point[] {
  const r = seeded(21);
  return Array.from({ length: 14 }, (_, i): Point => [width * (0.5 + 0.05 * Math.sin(i * 1.1)) + (i % 2 ? 9 : -9) * (0.5 + r() * 0.7), (height * i) / 13]);
}
