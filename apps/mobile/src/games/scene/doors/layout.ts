import type { SceneFrame } from "../frame";
import { sentence, type Sentence } from "../sentence";
import { clamp } from "../shapes";

/** The smallest a card gets. */
export const SMALLEST = 18;
/** Between two openings, and on both sides. */
export const POST = 13;
const SILL = 12;
const PAPER = { low: 86, usual: 102 } as const;

export interface DoorsLayout {
  /** Size of what is drawn on the doors, 1 on a usual phone. */
  k: number;
  x: number;
  width: number;
  /** The board over the doors, with the name of whoever chooses. */
  sign: { y: number; height: number };
  door: { y: number; width: number; height: number; x: readonly [number, number] };
  sill: number;
  paper: { x: number; y: number; width: number; height: number; band: number };
  /** Middle of the boards nailed across both doors, over the slip. */
  planks: { y: number; width: number; height: number };
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

export function doorsLayout(frame: SceneFrame): DoorsLayout {
  const { width, height, head, base, room, low, wide, scale } = frame;
  const across = Math.min(width - 10, wide ? 620 : 720);
  const x = (width - across) / 2;
  const big = Math.max(1, scale);
  const sign = { y: head + 4, height: wide ? 44 : (low ? 68 : 92) * Math.min(1.5, big) };
  const y = sign.y + sign.height + (wide ? 2 : 6);
  const tall = base - SILL - y;
  const leaf = (across - 14 - 3 * POST) / 2;
  const left = x + 7 + POST;
  const aside = wide ? 40 : Math.min(38, across * 0.095);
  const paper = { x: x + aside, y: y + (wide ? -8 : low ? 6 : 12), width: across - 2 * aside, height: tall - (wide ? -12 : low ? 22 : 46) };
  const slip = { left: (width - Math.min(width - 20, 620)) / 2, width: Math.min(width - 20, 620), bottom: height - base + 12, maxHeight: room - 40 };
  // Between the sign and the paper that says what it costs.
  const under = base - 12 - (low || wide ? PAPER.low : PAPER.usual) - 10;
  const plank = clamp((under - y) * 0.34, 38, 92 * big);
  return {
    k: Math.min(tall / 430, leaf / 158),
    x,
    width: across,
    sign,
    door: { y, width: leaf, height: tall, x: [left, left + leaf + POST] },
    sill: SILL,
    paper: { ...paper, band: clamp(paper.height * 0.15, 34, 70) },
    planks: { y: (y + under) / 2, width: Math.min(across + 8, width - 6), height: plank },
    slip,
  };
}

/** What the card says, in its box, under its band. */
export function cardIn({ width, height, band }: DoorsLayout["paper"], text: string): { words: Sentence; top: number } {
  const room = height - band - 22;
  const words = sentence(text, "title", width - 40, room, Math.min(50 * Math.max(1, width / 420), height * 0.13), SMALLEST);
  return { words, top: band + 10 + Math.max(0, (room - words.height) * 0.36) };
}
