import { bigWords, type BigWords } from "../bigWords";
import type { NameGrid } from "../bomb/layout";
import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";
import { clamp } from "../shapes";

/** The thick outline of the big objects. */
export const HEAVY = 5;
/** From the edge of the pad to where the finger may draw. */
export const PAD = { side: HEAVY, top: 15, foot: 20, pile: 12 } as const;
/** On the torn sheet, the drawing starts under the holes of the spiral. */
export const HOLES = 20;
/** From this many players the names wait behind a button, and the sheet takes their room. */
export const CROWD = 8;
const CROWD_DRUNK = 7;
const SIDE = 16;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ---- the pencil, lying, its point to the right

export const cap = (thick: number) => thick * 1.05;
export const tip = (thick: number) => thick * 1.15;
export const pencilName = (name: string, thick: number, room = Math.max(thick * 2.3, name.length > 8 ? thick * 2.9 : 0)) => fitSize(name, "numeral", thick * 0.86, room);
/** Where the name ends: the pencil never gets shorter than that. */
export const nameEnd = (name: string, thick: number) => cap(thick) + thick * 0.58 + textWidth(name, "numeral", pencilName(name, thick));

/** Where it broke, from one side to the other: how far each tooth stands out. */
export const TEETH = [-9, 14, -12, 19, -7, 13, -11] as const;

export interface Lying {
  x: number;
  y: number;
  length: number;
  thick: number;
}

// ---- the pad is shut

export interface ReadyLayout {
  pad: Box;
  /** Across its foot. */
  pencil: Lying & { turn: number };
  /** Another word: on the page, or beside the pad when it is too low to hold both. */
  swap: Box;
  /** Bottom of what the word may take, from the top of the page. */
  foot: number;
}

export function readyLayout(frame: SceneFrame): ReadyLayout {
  const { width, head, base, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const padWidth = wide ? clamp(width - 380, 220, 420) : Math.min(width - 52, 344 * big);
  const y = head + (wide ? 12 : low ? 14 : 26);
  const thick = wide ? 40 : low ? 58 : 72 * Math.min(big, 1.6);
  const height = base - y - (wide ? 22 : thick * 1.3);
  const length = Math.min(width * 1.02, padWidth * 1.24);
  const x = (width - padWidth) / 2;
  const button = low && !wide ? 50 : 54;
  const swap = wide ? { x: x + padWidth + 8, y: y + height * 0.36, width: x - 24, height: button } : { x: x + 20, y: y + PAD.top + (height - PAD.top - PAD.foot) * 0.7, width: padWidth - 40, height: button };
  return {
    pad: { x, y, width: padWidth, height },
    pencil: { x: (width - length) / 2, y: y + height - thick * (low ? 0.62 : 0.5), length, thick, turn: wide ? -4 : -7 },
    swap,
    foot: (wide ? y + height * 0.84 : swap.y) - y - 18,
  };
}

// ---- somebody draws

export interface DrawLayout {
  pencil: Lying;
  /** The seconds, at the end of what the pencil leaves behind. */
  count: { right: number; y: number; size: number };
  pad: Box;
  /** Where the finger draws. */
  canvas: Box;
  /** Tools and names: under the sheet, or beside it when the screen lies on its side. */
  panel: Box;
  aside: boolean;
  tool: number;
  padding: number;
  /** The names wait behind a button. */
  crowd: boolean;
  grid: NameGrid;
  button: number;
  /** The same panel, taller, once somebody has found it. */
  asking: { height: number; grid: NameGrid };
}

const TITLE = 22;
/** The line of ink on top of a panel, and the air under it. */
export const LIP = 6;
/** Five inks, undo and wipe share what is left of their line. */
export const toolWidth = (panelWidth: number) => Math.min(72, (Math.min(panelWidth, DOCK_WIDTH) - 26) / 7);
/** The question and the way back, over the names. */
export const ASK_LINE = 44;

/**
 * `ratio`: width over height of a sheet somebody has already drawn on. A phone that turns, or a player who comes
 * back, makes it smaller, never squashed.
 */
export function drawLayout(frame: SceneFrame, seats: number, drunk: boolean, ratio?: number): DrawLayout {
  const { width, height, head, bottom, low, wide, scale } = frame;
  const aside = width > height * 1.05;
  const big = clamp(scale, 1, 1.3);
  const thick = wide ? 34 : low ? 38 : 52 * big;
  const panelWidth = aside ? clamp(width * 0.36, 336, 400) : width;
  const tool = drunk ? 56 : Math.round(46 * big);
  const padding = wide ? 8 : low ? 8 : 12;
  const crowd = seats >= (drunk ? CROWD_DRUNK : CROWD);
  const button = wide ? 52 : low ? 56 : 62;

  const columns = aside || drunk ? 2 : seats === 4 ? 2 : 3;
  const cell = wide ? 42 : drunk ? 58 : low ? 44 : Math.round(50 * big);
  const gap = low || wide ? 7 : 9;
  const names = (rows: number, each: number, between: number) => TITLE + rows * (each + between) + 4;
  const under = crowd ? button + 10 : names(Math.ceil(seats / columns), cell, gap);
  const panelHeight = aside ? height - head : Math.max(frame.dock, LIP + padding + tool + 8 + under + bottom + (low ? 2 : 6));
  const panel = { x: width - panelWidth, y: height - panelHeight, width: panelWidth, height: panelHeight };

  // Everybody at once, when the names were behind the button.
  const many = aside ? (seats > 12 ? 3 : 2) : drunk && seats <= 10 ? 2 : 3;
  const rows = Math.ceil(seats / many);
  const around = LIP + padding + ASK_LINE + 4 + bottom + (low ? 2 : 6);
  const between = rows > 5 ? 7 : 9;
  const each = ((aside ? height - head : height - head - 90) - around) / rows - between;
  const askCell = clamp(each, 32, drunk ? 60 : 54 * big);
  const asking = { height: aside ? panelHeight : Math.max(panelHeight, around + rows * (askCell + between)), grid: { columns: many, cell: askCell, gap: between, byName: false } };

  const across = width - (aside ? panelWidth : 0);
  const top = head + 2 + thick + (wide ? 8 : low ? 10 : 16);
  const roomX = across - 16 - 2 * PAD.side;
  const roomY = (aside ? height - Math.max(8, bottom) : panel.y - 8) - top - PAD.top - PAD.foot;
  const kept = ratio ?? roomX / roomY;
  const canvasWidth = Math.min(roomX, roomY * kept);
  const canvasHeight = canvasWidth / kept;
  const pad = { x: (across - canvasWidth) / 2 - PAD.side, y: top, width: canvasWidth + 2 * PAD.side, height: canvasHeight + PAD.top + PAD.foot };
  const size = thick * 0.98;
  return {
    pencil: { x: 10, y: head + 2, length: across - 24 - size * 1.24, thick },
    count: { right: width - across + 14, y: head + 2, size },
    pad,
    canvas: { x: pad.x + PAD.side, y: pad.y + PAD.top, width: canvasWidth, height: canvasHeight },
    panel,
    aside,
    tool,
    padding,
    crowd,
    grid: { columns, cell, gap, byName: false },
    button,
    asking,
  };
}

// ---- the sheet, torn off

export interface SheetSpot {
  /** Middle of its torn edge. */
  x: number;
  y: number;
  /** Drawn on the pad over drawn here. */
  k: number;
  width: number;
  height: number;
  /** The line with the word. */
  line: number;
}

type Size = { width: number; height: number };

/** The drawing at one scale, as large as the box allows, with a line for the word. */
export function sheetIn(canvas: Size, box: Box, line: number, most = 1): SheetSpot {
  const k = Math.max(0.12, Math.min(most, box.width / (canvas.width + 2 * PAD.side), (box.height - line) / (canvas.height + HOLES)));
  const height = (canvas.height + HOLES) * k + line;
  return { x: box.x + box.width / 2, y: box.y + Math.max(0, (box.height - height) * 0.4), k, width: (canvas.width + 2 * PAD.side) * k, height, line };
}

export interface FoundLayout {
  sheet: SheetSpot;
  board: Box;
  /** Who scores, under it. */
  points: Box;
}

export function foundLayout(frame: SceneFrame, canvas: Size): FoundLayout {
  const { width, head, base, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const line = (wide ? 40 : low ? 44 : 56) * Math.min(big, 1.4);
  if (wide) {
    const half = width * 0.5;
    const board = { x: half + 6, y: head + (base - head) * 0.3, width: half - 26, height: 84 };
    return { sheet: sheetIn(canvas, { x: 24, y: head + 16, width: half - 48, height: base - head - 24 }, line), board, points: { x: board.x, y: board.y + board.height + 6, width: board.width, height: 44 } };
  }
  const tall = (low ? 74 : 96) * big;
  const under = 30 * big;
  const top = head + (low ? 16 : 26);
  const sheet = sheetIn(canvas, { x: 28, y: top, width: width - 56, height: base - under - 6 - tall + 10 - top }, line);
  const across = Math.min(width - 28, 700);
  const y = Math.min(sheet.y + sheet.height - 10, base - under - 6 - tall);
  return { sheet, board: { x: (width - across) / 2, y, width: across, height: tall }, points: { x: 16, y: y + tall + 2, width: width - 32, height: under } };
}

export interface BrokenLayout {
  title: Box & { words: BigWords };
  sheet: SheetSpot;
  /** The middle of the break. */
  x: number;
  y: number;
  thick: number;
  left: number;
  right: number;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** `paper`: height of the slip. */
export function brokenLayout(frame: SceneFrame, canvas: Size, title: string, paper: number): BrokenLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const across = wide ? width * 0.52 : width;
  const thick = wide ? 50 : low ? 64 : 88 * Math.min(big, 1.6);
  const slipWidth = wide ? width - across - 34 : Math.min(width - 20, DOCK_WIDTH);
  const slip = { left: wide ? across + 14 : (width - slipWidth) / 2, width: slipWidth, bottom: height - base + 12, maxHeight: wide ? room * 0.5 : Math.max(paper, room * 0.3) };
  const words = bigWords(title, wide ? slipWidth : width - 32, wide ? room - paper - 30 : (low ? 88 : 132) * big, (low || wide ? 54 : 74) * big, wide ? 3 : 2);
  const tall = words.lines.length * words.pitch + words.size * 0.2;
  const titleBox = { x: wide ? across + 14 : 16, y: head + (wide ? 4 : 0), width: wide ? slipWidth : width - 32, height: tall, words };
  const y = wide ? base - thick * 0.9 : base - 12 - paper - thick * (low ? 0.7 : 0.86);
  const top = wide ? head + 8 : head + tall + (low ? 4 : 10);
  const line = (wide ? 38 : low ? 42 : 54) * Math.min(big, 1.4);
  const sheet = sheetIn(canvas, { x: across * 0.14, y: top, width: across * 0.72, height: y + thick * 0.52 - top }, line);
  return { title: titleBox, sheet, x: across * 0.525, y, thick, left: across * 0.65, right: across * 0.47, slip };
}
