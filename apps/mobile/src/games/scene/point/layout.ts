import { DOCK_WIDTH, type SceneFrame } from "../frame";
import { fitSize, textWidth } from "../metrics";
import { sentence, type Sentence } from "../sentence";
import { clamp } from "../shapes";

/** The smallest a question gets, on the palm and over the boards. */
export const SMALLEST = 17;
/** The hand is drawn 352 wide around its middle, the cuff hides the last 24 of its wrist. */
const HAND = 352;
const TUCK = 24;

export interface HandBox {
  /** Size of the drawing, 1 on a usual phone. */
  k: number;
  x: number;
  /** Top of the palm on the screen; the index goes up from there. */
  top: number;
  /** Lengths of the drawing: the palm, then the index (0: a closed fist). */
  palm: number;
  index: number;
  cuff: { x: number; y: number; width: number; height: number };
  /** Where the words are: on the palm, or beside the hand on a phone held sideways. */
  words: { x: number; y: number; width: number; height: number; beside: boolean };
}

interface HandOptions {
  /** A closed fist. */
  fist?: boolean;
  /** Bottom of the cuff. */
  low?: number;
  /** Height kept over the tip of the index, or over the words beside the hand. */
  over?: number;
  /** Height kept under the words beside the hand. */
  below?: number;
  /** Right end of the drawing, when something else stands beside it. */
  right?: number;
}

/** A giant foam hand that stands on the dock, as tall as the room it has. */
export function handBox(frame: SceneFrame, { fist = false, low = frame.base, over = 0, below = 0, right = frame.width }: HandOptions = {}): HandBox {
  const { head, wide, scale } = frame;
  const cuff = clamp((low - head) * (wide ? 0.24 : 0.18), 44, 92 * Math.max(1, Math.min(1.5, scale)));
  const tall = low - cuff + TUCK - head - (wide ? 0 : over) - 8;
  const across = wide ? Math.min(right, frame.width * 0.4) : right;
  const k = Math.min(1.9, (across - 20) / HAND, tall / (fist ? 222 : 316));
  const index = fist ? 0 : Math.min(172, (tall * 0.36) / k);
  const palm = (tall - (fist ? 34 * k : index * k)) / k;
  const top = low - cuff + TUCK - palm * k;
  const x = across / 2 + (fist ? 0 : 4 * k);
  const beside = wide && right === frame.width;
  const half = 127 * k;
  return {
    k,
    x,
    top,
    palm,
    index,
    cuff: { x: across / 2, y: low - cuff / 2 - 4, width: across - 24, height: cuff },
    words: beside ? { x: across + 12, y: head + 8 + over, width: right - across - 40, height: low - head - 20 - over - below, beside } : { x: x - 6 * k - half, y: top + 32 * k, width: 2 * half, height: (palm - 72) * k, beside },
  };
}

export interface HandWords {
  main: Sentence;
  sub: Sentence | null;
  /** From the top of the box. */
  top: number;
}

/** What is written on the palm: a sentence, sometimes a second one under it. */
export function handWords({ words }: HandBox, text: string, sub?: string, largest = 46): HandWords {
  const { width, height, beside } = words;
  const under = sub ? sentence(sub, "bold", width, height * 0.45, 22, 15, 1.14) : null;
  const room = height - (under ? under.height + 8 : 0);
  const main = sentence(text, "title", width, room, clamp(width / 6, 26, largest * Math.max(1, width / 280)), SMALLEST);
  return { main, sub: under, top: Math.max(0, (height - main.height - (under ? under.height + 8 : 0)) * (beside ? 0.5 : 0.42)) };
}

/** A name standing on the tip of the index. */
export function pokedBox(frame: SceneFrame, box: HandBox, over: number) {
  const width = Math.min(frame.width - 40, 320 * Math.max(1, frame.scale));
  const height = over - 8;
  if (box.words.beside) return { x: box.words.x + box.words.width / 2, y: frame.head + 10 + height / 2, width: Math.min(width, box.words.width), height };
  return { x: clamp(box.x - 96 * box.k, width / 2 + 12, frame.width - width / 2 - 12), y: box.top - box.index * box.k + 7 - height / 2, width, height };
}

export interface Cell {
  x: number;
  y: number;
  /** The hands come in from the left. */
  left: boolean;
}

export interface RowsLayout {
  question: { x: number; y: number; words: Sentence };
  cells: Cell[];
  width: number;
  height: number;
  cols: number;
  /** Room of the longest name: the counts stand in line. */
  names: number;
  /** Size of the hands. */
  k: number;
}

/** The least a board can be: a finger has to find it. */
export const TOUCH = 44;

/** One board each under the question. */
export function rowsLayout(frame: SceneFrame, people: readonly string[], text: string): RowsLayout {
  const count = people.length;
  const { width, head, base, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const words = sentence(text, "title", width - 36, wide ? 40 : low ? 60 : 76 * big, 28 * big, SMALLEST - 1, 1.12);
  const top = head + 4 + words.height + (low || wide ? 8 : 12);
  const room = base - 10 - top;
  let cols = wide ? Math.min(3, count) : count <= 7 ? 1 : 2;
  const rows = () => Math.ceil(count / cols);
  const gap = () => (rows() > 6 ? 6 : 8);
  const tall = () => (room - gap() * (rows() - 1)) / rows();
  while (tall() < TOUCH && cols < 6) cols += 1;
  const height = Math.min(84 * big, tall());
  const across = (width - 24 - (cols - 1) * 8) / cols;
  const y = top + (room - rows() * (height + gap()) + gap()) / 2;
  const share = across * (cols === 1 ? 0.5 : 0.44);
  const names = Math.max(...people.map((name) => textWidth(name, "numeral", nameSize(height, share, name))));
  return {
    question: { x: 18, y: head + 4, words },
    cells: Array.from({ length: count }, (_, i) => ({ x: 12 + (i % cols) * (across + 8), y: y + Math.floor(i / cols) * (height + gap()), left: cols === 2 && i % 2 === 0 })),
    width: across,
    height,
    cols,
    names: Math.min(share, names),
    k: Math.min(0.82 * big, (height - 8) / 98),
  };
}

const nameSize = (height: number, room: number, name: string) => fitSize(name, "numeral", Math.min(height * 0.62, 60), room);

/** Inside a board: the name, its count, then where each hand reaches, from the side the hands come from. */
export function rowInside({ width, height, k, cols, names }: Pick<RowsLayout, "width" | "height" | "k" | "cols" | "names">, name: string, count: number, counted: boolean) {
  const radius = counted ? Math.min(24, height * 0.34) : 0;
  const taken = 14 + names + 10 + 2 * radius + 6;
  const room = width - taken;
  const first = Math.min(room, (cols === 1 ? 118 : 64) * k + 42);
  const step = count > 1 ? Math.min(28 * k + 4, (room - first) / (count - 1)) : 0;
  return { size: nameSize(height, names + 0.5, name), radius, reach: Array.from({ length: count }, (_, i) => first + step * i) };
}

export interface Slot {
  /** On which side of the board it hits, as a share of its half size. */
  x: number;
  y: number;
  /** Which way the finger points, in degrees. */
  turn: number;
  k: number;
}
const s = (x: number, y: number, turn: number, k = 1): Slot => ({ x, y, turn, k });
/** From everywhere: the first ones from the corners, then the ones that fill the gaps. */
const AROUND: readonly Slot[] = [s(-0.62, -1, 58), s(0.6, 1, -120), s(0.5, -1, 116), s(-0.6, 1, -58), s(-1, 0, 0), s(1, 0.1, 180), s(-1, -0.62, 22, 0.8), s(1, -0.6, 158, 0.8), s(-1, 0.6, -20, 0.8), s(1, 0.66, 200, 0.8), s(0, -1, 90, 0.8), s(0.02, 1, -90, 0.8), s(-0.8, -1, 48, 0.7), s(0.82, -1, 132, 0.7), s(-0.84, 1, -46, 0.7), s(0.86, 1, -134, 0.7)];

export interface Target {
  x: number;
  y: number;
  width: number;
  height: number;
  slots: readonly Slot[];
}

export interface JabsLayout {
  targets: Target[];
  k: number;
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** Who was pointed at the most, in the middle, with every finger back on their name. */
export function jabsLayout(frame: SceneFrame, winners: number, fingers: number, payers: number, drunk: boolean): JabsLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const big = Math.max(1, scale);
  const paper = payers <= 1 ? (drunk ? 116 : low ? 88 : 104) : Math.min(room * 0.45, 24 + payers * (drunk ? 78 : 66));
  const slipWidth = Math.min(width - 20, DOCK_WIDTH);
  const slip = wide ? { left: width * 0.6, width: width * 0.4 - 14, bottom: height - base + 12, maxHeight: room - 20 } : { left: (width - slipWidth) / 2, width: slipWidth, bottom: height - base + 12, maxHeight: paper };
  const across = wide ? width * 0.58 : width;
  const top = head + 6;
  const bottom = wide ? base - 8 : base - 12 - paper - 8;
  if (winners <= 1) {
    const tall = wide ? 84 : (low ? 104 : 132) * big;
    const y = (top + bottom) / 2;
    const board = { x: across / 2, y, width: wide ? Math.min(across * 0.46, 260) : Math.min(276 * big, across - 100), height: tall };
    // Short of height, the hands come from the sides, one over the other.
    const sides = Array.from({ length: fingers }, (_, i) => {
      const row = Math.floor(i / 2);
      const rows = Math.max(1, Math.ceil(fingers / 2) - 1);
      const lean = fingers <= 2 ? 0 : (row / rows - 0.5) * 2;
      return s(i % 2 ? 1 : -1, lean * 0.7, i % 2 ? 180 + lean * 30 : -lean * 30, 1);
    });
    const around = Array.from({ length: fingers }, (_, i) => AROUND[i % AROUND.length]!);
    const k = wide ? 0.62 : Math.min(1.04 * big, (y - tall / 2 + 8 - top) / 196) * (fingers > 10 ? 0.84 : 1);
    return { targets: [{ ...board, slots: wide ? sides : around }], k, slip };
  }
  const cols = winners > 8 ? 3 : winners > 3 || (wide && winners > 1) ? 2 : 1;
  const rows = Math.ceil(winners / cols);
  const each = (bottom - top) / rows;
  const tall = Math.min(148 * big, each - 12);
  const apart = across / cols;
  const board = { width: cols === 1 ? Math.min(236 * big, across - 130) : apart - (cols === 2 ? 52 : 24), height: tall };
  const k = Math.min(1.1 * big, tall / 104) * (fingers > 4 ? 0.8 : 1);
  return {
    k,
    slip,
    targets: Array.from({ length: winners }, (_, i) => {
      const col = i % cols;
      const last = i >= winners - (winners % cols || cols);
      const shift = last && winners % cols ? ((cols - (winners % cols)) * apart) / 2 : 0;
      const outer = cols === 1 ? [-1, 1] : col === 0 ? [-1] : col === cols - 1 ? [1] : [];
      const shown = outer.length === 0 || shift ? 0 : Math.min(fingers, cols === 1 ? 6 : tall > 90 ? 2 : 1);
      const perSide = Math.ceil(shown / Math.max(1, outer.length));
      const slots = Array.from({ length: shown }, (_, j) => {
        const side = outer[j % outer.length]!;
        const row = Math.floor(j / outer.length) - (perSide - 1) / 2;
        return s(side, row * (cols === 1 ? 0.7 : 0.9), side < 0 ? 0 : 180, 1);
      });
      return { ...board, x: (col + 0.5) * apart + shift + (cols === 2 && !shift ? (col ? -14 : 14) : 0), y: top + (Math.floor(i / cols) + 0.5) * each, slots };
    }),
  };
}

export interface NamesLayout {
  top: number;
  cells: { x: number; y: number }[];
  width: number;
  height: number;
}

/** The names under the secret card: everybody has one, the reader included. */
export function namesLayout(frame: SceneFrame, count: number, drunk: boolean): NamesLayout {
  const { width, base, wide, head, scale } = frame;
  const from = wide ? width * 0.42 : 12;
  const cols = count <= 3 ? count : wide ? (count <= 9 ? 3 : 4) : count <= 6 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const gap = 6;
  const height = wide ? clamp((base - head - 20 - gap * (rows - 1)) / rows, TOUCH, 64) : count > 6 ? (rows > 3 ? TOUCH : 48 * Math.max(1, scale)) : (drunk ? 64 : 58) * Math.max(1, scale);
  const across = (width - 12 - from - gap * (cols - 1)) / cols;
  const tall = rows * (height + gap) - gap;
  const top = wide ? head + (base - head - tall) / 2 : base - 12 - tall;
  return { top, width: across, height, cells: Array.from({ length: count }, (_, i) => ({ x: from + (i % cols) * (across + gap), y: top + Math.floor(i / cols) * (height + gap) })) };
}
