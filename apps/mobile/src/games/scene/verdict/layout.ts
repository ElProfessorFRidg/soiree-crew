import type { SceneFrame } from "../frame";
import { sentence, type Sentence } from "../sentence";
import { clamp, rad } from "../shapes";

/** The smallest a question gets. */
export const SMALLEST = 18;
/** Degrees the beam reaches while the table votes, then once the gavel has struck. */
export const LEAN = 14;
export const DOWN = 24;
/** From the pivot to a hook, before scale. */
const ARM = 97;
/** What the paper takes: one payer, two payers. */
const PAPER = { low: 86, usual: 102, two: 152, big: 176 } as const;
/** Below the board, the hollow of the pan. */
export const DISH = 26;
/** Under the board, for the number of votes. */
const AIR = 28;
/** What the shout asks for, before scale. */
const SHOUT = 88;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VerdictLayout {
  /** Size of the scales, 1 on a usual phone. */
  k: number;
  /** The pivot; the room is cut in two at `x`. */
  pivot: { x: number; y: number };
  arm: number;
  /** From a hook to the floor of its pan. */
  chain: number;
  board: { width: number; height: number };
  /** The foot, where the votes to come are waiting. */
  foot: { half: number; top: number; height: number };
  iron: Pile;
  question: Box;
  /** How the scales stand once the gavel is down. */
  after: { alone: Stand; two: Stand; none: Stand };
  touch: readonly [Box, Box];
  /** Middles of the two buttons that take a vote back. */
  minus: readonly [{ x: number; y: number }, { x: number; y: number }];
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** The scales between the word that is shouted over them and the paper under them. */
export interface Stand {
  /** The point they shrink towards: under the lowest pan. */
  from: number;
  up: number;
  /** Below 1 when the screen is short: a word nobody reads is no verdict. */
  size: number;
  shout: Box;
}

export interface Pile {
  /** Width of one weight. */
  size: number;
  /** How many stand on the floor of the pan before one goes on top. */
  across: number;
}

/** A triangle of weights wide enough for `most` of them. */
export function pileFor(most: number, width: number, height: number, largest: number): Pile {
  let across = 3;
  while ((across * (across + 1)) / 2 < most) across++;
  const rows = Math.min(across, Math.ceil(most / across) + (most > across ? 1 : 0));
  return { across, size: Math.min(largest, width / (across * 1.04), height / (rows * 0.86 + 0.4)) };
}

/** Where the i-th of `count` weights stands: its base, from the middle of the pan's floor. */
export function weightAt({ size, across }: Pile, i: number, count: number): { x: number; y: number } {
  let row = 0;
  let before = 0;
  while (i >= before + across - row && row < across - 1) {
    before += across - row;
    row++;
  }
  const inRow = Math.min(across - row, count - before);
  return { x: (i - before - (inRow - 1) / 2) * size * 1.04, y: -row * size * 0.86 };
}

/** How tall `count` weights stand, handle not included. */
export const pileHeight = (pile: Pile, count: number): number => (count > 0 ? -weightAt(pile, count - 1, count).y + pile.size * 0.86 : 0);

/** Degrees of the beam while they vote: the first vote already shows, a landslide does not turn it over. */
export const leanOf = (votes: readonly [number, number]): number => LEAN * Math.tanh((votes[1] - votes[0]) / 2.4);

/** The question in its box, under its first words. */
export function questionIn(box: Box, prompt: string, text: string): { lead: number; words: Sentence; top: number } {
  const lead = clamp(box.height * 0.15, SMALLEST, 34);
  const words = sentence(text, "title", box.width, box.height - lead * 1.3, 52, SMALLEST);
  return { lead, words, top: Math.max(0, (box.height - lead * 1.3 - words.height) * 0.4) };
}

/** `longest`: the longest question of the game, so that the scales stay where they are from one to the next. */
export function verdictLayout(frame: SceneFrame, longest: string, voters: number, drunk: boolean): VerdictLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const board = { width: 178, height: low || wide ? 58 : 70 };
  const one = low ? PAPER.low : PAPER.usual;
  const both = drunk ? PAPER.big : PAPER.two;
  const down = (degrees: number, k: number) => Math.sin(rad(degrees)) * ARM * k;
  if (wide) {
    const left = Math.min(width * 0.44, 460);
    const middle = left + (width - left) / 2;
    const k = Math.min(0.78, ((width - left) / 2 - 8) / (ARM + board.width / 2));
    const y = head + 14 * k + down(DOWN, k) + 6;
    const foot = { half: 112, height: 40, top: base - 40 };
    const tall = 46;
    const chain = foot.top - y - tall - DISH * k + 4;
    const words = { x: 28, y: head + 2, width: left - 44, height: room - 14 };
    const flat = { from: 0, up: 0, size: 1 };
    const shout = { ...words, height: room - PAPER.low - 34 };
    return {
      k,
      pivot: { x: middle, y },
      arm: ARM * k,
      chain,
      board: { width: board.width * k, height: tall },
      foot,
      iron: pileFor(voters, board.width * k - 16, chain - 26, 24),
      question: words,
      after: { alone: { ...flat, shout }, two: { ...flat, shout: { ...shout, height: room - PAPER.two - 24 } }, none: { ...flat, shout: words } },
      touch: [
        { x: left, y: head, width: middle - left, height: room },
        { x: middle, y: head, width: width - middle, height: room },
      ],
      minus: [{ x: middle - foot.half - 32, y: base - 27 }, { x: middle + foot.half + 32, y: base - 27 }],
      slip: { left: 20, width: left - 28, bottom: height - base + 12, maxHeight: room - 20 },
    };
  }
  const half = width / 2;
  const across = Math.min(width - 36, 640);
  const k = Math.min(Math.max(1, scale), (half - 6) / (ARM + board.width / 2));
  const tall = board.height * k;
  const read = sentence(longest, "title", across, 0, SMALLEST, SMALLEST);
  const question = { x: (width - across) / 2, y: head + 4, width: across, height: Math.max(read.height + SMALLEST * 1.3 + 4, (low ? 112 : 150) * k) };
  const y = question.y + question.height + 26 * k;
  const room2 = base - y - tall - DISH * k;
  const footHeight = clamp(room * 0.17, 56, 104 * k);
  const foot = { half: Math.min(half - 64, 131 * k), height: footHeight, top: base - footHeight };
  const chain = room2 - footHeight;
  const stand = (sink: number, paper: number): Stand => {
    const from = y + sink + chain + tall + AIR * k;
    const up = paper > 0 ? Math.max(0, from - (base - 12 - paper)) : 0;
    const top = y - Math.max(sink, 6 * k) - 14 * k;
    const free = top - up - question.y;
    const size = clamp(1 - (SHOUT * k - free) / (from - top), 0.78, 1);
    return { from, up, size, shout: { ...question, x: 16, width: width - 32, height: from - up - (from - top) * size - question.y } };
  };
  return {
    k,
    pivot: { x: half, y },
    arm: ARM * k,
    chain,
    board: { width: board.width * k, height: tall },
    foot,
    iron: pileFor(voters, board.width * k - 22, chain * 0.68, 30 * k),
    question,
    after: { alone: stand(down(DOWN, k), one), two: stand(0, both), none: stand(0, 0) },
    touch: [
      { x: 0, y: y - 30, width: half, height: base - y + 30 },
      { x: half, y: y - 30, width: half, height: base - y + 30 },
    ],
    minus: [{ x: half - foot.half - 34, y: base - 32 }, { x: half + foot.half + 34, y: base - 32 }],
    slip: { left: (width - Math.min(width - 20, 620)) / 2, width: Math.min(width - 20, 620), bottom: height - base + 12, maxHeight: room - 40 },
  };
}
