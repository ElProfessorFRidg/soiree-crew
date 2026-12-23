import { bigWords, type BigWords } from "../bigWords";
import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";
import { clamp } from "../shapes";
import { cap, LIP, PAD, sheetIn, tip, toolWidth, type Box, type DrawLayout, type Lying, type SheetSpot } from "./layout";
import { PINNED } from "./steps";

// Where everything goes when everybody has their own phone.

/** Width over height of a sheet, the same on every phone of a room: nobody sees a squashed picture. */
export const SHEET_RATIO = 1.1;
/** Letters in the code of a room. */
export const CODE = 4;
const SIDE = 16;

// ---- before a room

export interface EntryLayout {
  pad: Box;
  /** What is written on it. */
  inside: Box;
  /** One letter of the code. */
  cell: number;
  /** A choice. */
  choice: number;
  /** Side of the little drawing that fills the page while no room is open. 0: no room for it. */
  doodle: number;
  /** Code on the left, the rest on the right. */
  columns: boolean;
}

export function entryLayout(frame: SceneFrame, drunk: boolean): EntryLayout {
  const { width, head, base, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const across = Math.min(width - 16, wide ? 760 : 560);
  const y = head + (low ? 12 : 16);
  const pad = { x: (width - across) / 2, y, width: across, height: base - y - (low ? 8 : 14) };
  const inside = { x: pad.x + 20, y: y + 44, width: across - 40, height: pad.height - 44 - PAD.pile - 20 };
  const choice = drunk ? 56 : low ? 46 : 50;
  const cell = Math.min(((wide ? inside.width / 2 - 14 : inside.width) - 3 * 10) / CODE, wide ? 74 : low ? 66 : 84 * big);
  const taken = 31 + cell * 1.08 + 2 * choice + 14 + 2 * 20;
  const left = inside.height - taken;
  return { pad, inside, cell, choice, doodle: wide || left < 120 ? 0 : Math.min(left, inside.width * 0.7, 260 * big), columns: wide };
}

// ---- waiting for everybody

export interface LobbyLayout {
  pad: Box;
  /** Size of the letters of the code. */
  code: number;
  /** How many, how long, how hard. */
  info: Box;
  pencils: { x: number; y: number; length: number; thick: number; gap: number };
}

export function lobbyLayout(frame: SceneFrame, count: number): LobbyLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const rows = Math.max(count, 5);
  const gap = low || wide ? 6 : 9;
  if (wide) {
    const across = width * 0.4;
    const pad = { x: 20, y: head + 14, width: across - 20, height: Math.min(150, room - 60) };
    const thick = clamp((room - 16 - (rows - 1) * gap) / rows, 20, 42);
    return { pad, code: codeSize(pad), info: { x: 20, y: pad.y + pad.height + 8, width: across - 20, height: 26 }, pencils: { x: across + 24, y: head + 8, length: width - across - 48, thick, gap } };
  }
  const across = Math.min(width - 60, 420 * big);
  const pad = { x: (width - across) / 2, y: head + (low ? 12 : 18), width: across, height: low ? 112 : 168 * Math.min(big, 1.3) };
  const info = { x: 16, y: pad.y + pad.height + (low ? 6 : 12), width: width - 32, height: 26 * Math.min(big, 1.3) };
  const y = info.y + info.height + (low ? 6 : 12);
  const thick = clamp((base - 10 - y - (rows - 1) * gap) / rows, 22, (low ? 40 : 52) * big);
  const length = Math.min(width - 32, DOCK_WIDTH);
  return { pad, code: codeSize(pad), info, pencils: { x: (width - length) / 2, y, length, thick, gap } };
}
const codeSize = (pad: Box) => Math.min((pad.height - 50) * 1.16, fitSize("WWWW", "numeral", 400, pad.width - 56));

// ---- a turn

/** What this phone does during a turn. */
export type Role = "draws" | "guesses" | "found";

export interface RoomLayout extends Pick<DrawLayout, "pencil" | "count" | "pad" | "canvas" | "panel" | "aside" | "padding" | "tool"> {
  /** The word to draw, or the letters to find. In the panel when it stands beside the sheet. Null once it is found. */
  strip: Box | null;
  /** What is slammed on the foot of the sheet when this phone finds it. */
  band: Box;
  /** Lines of what the others say. */
  lines: number;
  line: number;
  field: number;
  /** The names of those who have found it, under the tools. */
  chip: number;
  /** The pencil has gone up into the header, to leave its place to the sheet. */
  high: boolean;
}

/**
 * `keyboard`: how much of the screen it covers. `climbs`: the header can give its title away.
 * Nobody looks at the drawing as hard as when they type: the keyboard takes everything else first.
 */
export function turnLayout(frame: SceneFrame, role: Role, { keyboard, drunk, climbs }: { keyboard: number; drunk: boolean; climbs: boolean }): RoomLayout {
  const { width, height, headTop, head, bottom, low, wide, scale } = frame;
  const aside = width > height * 1.05;
  const big = clamp(scale, 1, 1.3);
  const typing = role === "guesses" ? keyboard : 0;
  // On a short phone it goes up even where the header holds the way home: that comes back with the last key.
  const high = typing > 0 && (climbs || low) && !aside;
  const thick = high ? Math.min(32, (width - 211) / 5.72) : wide ? 34 : low ? 36 : typing > 0 ? 38 : 46 * big;
  const padding = typing > 0 || wide || low ? 8 : 12;
  const tool = drunk ? 56 : Math.round(46 * big);
  const field = drunk ? 60 : 52;
  const line = Math.round(25 * big);
  const chip = Math.round((low || wide ? 34 : 40) * big);
  const foot = typing > 0 ? typing + 8 : bottom + (low ? 4 : 8);
  const pencilY = high ? headTop + 6 : head + 2;
  const above = role === "draws" && !aside ? (low ? 56 : 66 * big) : 0;
  const below = role === "guesses" && !aside ? (typing > 0 ? 34 : low ? 40 : 54 * big) : 0;
  const bandHeight = (low || wide ? 58 : 76) * big;

  const size = thick * 0.98;
  const top = (high ? head : pencilY + thick) + (low || typing > 0 ? 8 : 14);
  const padTop = top + (above ? above + (low ? 8 : 14) : 0);
  const sides = 2 * PAD.side;
  const ends = PAD.top + PAD.foot;

  /** The sheet, as large as what is left allows, `tall` being taken from the bottom. */
  const sheet = (tall: number) => {
    const spare = role === "found" && !aside ? bandHeight * 0.62 : below;
    const roomY = height - tall - padTop - ends - spare - 8;
    const roomX = (aside ? Math.min(width * 0.62, width - 330) : width) - 16 - sides;
    const w = Math.max(90, Math.min(roomX, roomY * SHEET_RATIO));
    return { width: w, height: w / SHEET_RATIO, spare: Math.max(0, roomY - w / SHEET_RATIO) };
  };

  let lines = role === "draws" ? 0 : low || wide ? 2 : 3;
  const panelFor = (shown: number) => {
    const content = role === "draws" ? tool + 8 + chip : role === "found" ? 34 + shown * line : shown * line + (shown ? 8 : 0) + field + 4;
    const all = LIP + padding + content + foot;
    return typing > 0 ? all : Math.max(frame.dock, all);
  };
  if (typing > 0 && !aside) {
    // One line of what the others try, if the sheet does not pay for it.
    const best = sheet(panelFor(0)).width;
    lines = sheet(panelFor(1)).width > Math.min(best, (width - 26) * 0.8) - 1 ? 1 : 0;
  }
  // Beside the sheet, a keyboard covers what it covers: under half its size a drawing says nothing.
  const canvas = sheet(aside ? Math.max(bottom, 8, Math.min(typing, (height - padTop) * 0.5)) : panelFor(lines));
  const padWidth = canvas.width + sides;
  // The column of the sheet stays as wide when a keyboard makes it smaller: what is beside it does not move.
  const column = aside ? sheet(Math.max(bottom, 8)).width + sides : width;
  const pad = { x: (aside ? 10 : 0) + (column - padWidth) / 2, y: padTop + (aside ? 0 : canvas.spare * (role === "draws" ? 0.4 : 0.3)), width: padWidth, height: canvas.height + ends };
  const tall = panelFor(lines);
  const panel = aside ? { x: 10 + column + 14, y: head, width: width - column - 24, height: height - head } : { x: 0, y: height - tall, width, height: tall };
  const right = high ? 112 : width - (aside ? 10 + column : width) + 14;
  const x = high ? 50 : 10;
  const strip =
    role === "found"
      ? null
      : aside
        ? { x: SIDE, y: 0, width: panel.width - 2 * SIDE - LIP, height: wide ? 56 : 66 * big }
        : role === "draws"
          ? { x: 10, y: top, width: width - 20, height: above }
          : { x: 12, y: pad.y + pad.height + (typing > 0 ? 0 : 6) + canvas.spare * 0.25, width: width - 24, height: below };
  if (aside) lines = clamp(Math.floor((panel.height - padding - (strip ? strip.height + 12 : 34) - (role === "guesses" ? field + 16 : role === "draws" ? tool + 8 + chip : 0) - foot - 8) / line), 0, 9);
  const bandWidth = Math.min(padWidth + (aside ? 0 : 4), 720);
  return {
    pencil: { x, y: pencilY, length: width - x - right - 10 - size * 1.24, thick },
    count: { right, y: pencilY, size },
    pad,
    canvas: { x: pad.x + PAD.side, y: pad.y + PAD.top, width: canvas.width, height: canvas.height },
    panel,
    aside,
    padding,
    tool,
    strip,
    band: { x: pad.x + (padWidth - bandWidth) / 2, y: pad.y + pad.height - bandHeight * (aside ? 0.94 : 0.42), width: bandWidth, height: bandHeight },
    lines,
    line,
    field,
    chip,
    high,
  };
}
export { toolWidth };

// ---- the turn is over

export interface RevealLayout {
  sheet: SheetSpot;
  /** Why it is over. */
  reason: Box;
  /** Who earns what. */
  gains: Box[];
}

/** Beside a sheet this tall: it hangs a little crooked, and its foot must stay on the screen. */
const lean = (tall: number) => 12 + tall * Math.sin((-PINNED * Math.PI) / 180);

export function revealLayout(frame: SceneFrame, canvas: { width: number; height: number }, count: number): RevealLayout {
  const { width, height, head, bottom, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const line = (wide ? 40 : low ? 44 : 56) * Math.min(big, 1.4);
  const end = height - Math.max(bottom, 12) - (low ? 4 : 12);
  const gap = low || wide ? 7 : 10;
  const cell = (low || wide ? 42 : 54) * Math.min(big, 1.3);
  const tall = (low || wide ? 30 : 36) * Math.min(big, 1.3);
  const columns = count > 2 ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const left = wide ? width * 0.5 + 6 : Math.max(SIDE, (width - DOCK_WIDTH) / 2);
  const across = wide ? width - left - 20 : width - 2 * left;
  const block = tall + (rows ? 6 + rows * (cell + gap) - gap : 0);
  const from = wide ? head + Math.max(8, (end - head - block) / 2) : end - block;
  const top = head + (low || wide ? 16 : 26);
  const box = wide ? { x: 24, y: top, width: width * 0.5 - 48, height: end - top } : { x: lean(from - 12 - top), y: top, width: width - 2 * lean(from - 12 - top), height: from - 12 - top };
  const sheet = sheetIn(canvas, box, line);
  // What is left over goes around the block, not above it alone.
  const free = wide ? 0 : Math.max(0, from - 12 - sheet.y - sheet.height);
  const y = from - free * 0.45;
  const one = (across - (columns - 1) * gap) / columns;
  return {
    sheet,
    reason: { x: left, y, width: across, height: tall },
    gains: Array.from({ length: count }, (_, i) => ({ x: left + (i % columns) * (one + gap), y: y + tall + 6 + Math.floor(i / columns) * (cell + gap), width: one, height: cell })),
  };
}

// ---- the end: the longest pencil wins

export interface ScoreRow extends Lying {
  /** Size of the name on it. */
  name: number;
}
export interface ScoresLayout {
  title: Box & { words: BigWords };
  rows: ScoreRow[];
  /** Where the names start, after the place. */
  names: number;
}

export function scoresLayout(frame: SceneFrame, title: string, players: readonly { name: string; score: number }[]): ScoresLayout {
  const { width, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const titleWidth = wide ? width * 0.36 : width - 32;
  const words = bigWords(title, titleWidth, wide ? room * 0.6 : (low ? 96 : 150) * big, (low || wide ? 70 : 100) * big, 3);
  const tall = words.lines.length * words.pitch + words.size * 0.2;
  const titleBox = { x: wide ? width - titleWidth - 16 : 16, y: head + (wide ? 16 : low ? 4 : 10), width: titleWidth, height: tall, words };
  const top = wide ? head + 12 : titleBox.y + tall + (low ? 8 : 20);
  const gap = low || wide ? 6 : 10;
  const n = Math.max(1, players.length);
  const thick = clamp((base - 12 - top - (n - 1) * gap) / n, 22, (wide ? 40 : 58) * big);
  const names = 14 + thick * 0.72;
  const across = wide ? width - titleWidth - 40 : width;
  const best = Math.max(1, ...players.map((p) => p.score));
  // The number stands after the point.
  const most = across - 14 - textWidth(String(best), "numeral", thick * 0.66) - thick * 0.2;
  const sizes = players.map(({ name }) => fitSize(name, "numeral", thick * 0.7, most * 0.72 - names - tip(thick) - thick * 0.3));
  // All of them hold their name; what comes after that is the score, and nothing else.
  const least = Math.max(0, ...players.map(({ name }, i) => names + textWidth(name, "numeral", sizes[i]!) + thick * 0.3 + tip(thick)));
  return {
    title: titleBox,
    names,
    rows: players.map(({ score }, i) => ({ x: 0, y: top + i * (thick + gap), length: least + ((most - least) * Math.max(0, score)) / best, thick, name: sizes[i]! })),
  };
}

/** For a name, on a whole pencil. */
export const nameRoom = (length: number, thick: number) => length - cap(thick) - tip(thick) - thick * 0.5;
/** The broken pencil of somebody whose phone is away: how much of it is left. */
export const STUB = 0.56;
export const stubRoom = (length: number, thick: number) => length * STUB - cap(thick) - thick * 0.62;
