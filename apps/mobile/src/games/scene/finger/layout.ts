import { FINGER_MAX } from "@crew/games";
import type { SceneFrame } from "../frame";
import { clamp } from "../shapes";

/** A trap in its own units: the finger is on 0,0, on the cheese. */
export const TRAP = { left: -58, right: 58, top: -104, bottom: 68, hinge: -34, reach: 62 } as const;
/** What a fingertip hides, in px: nothing to read is ever put there. */
export const TIP = 36;

export interface Point {
  x: number;
  y: number;
}

/** How big traps can be without hiding each other's number: the two closest fingers decide. */
export function trapScale(fingers: readonly Point[], frame: SceneFrame): number {
  let room = Infinity;
  fingers.forEach((a, i) => {
    for (const b of fingers.slice(i + 1)) room = Math.min(room, Math.max(Math.abs(a.x - b.x) / (TRAP.right - TRAP.left + 4), Math.abs(a.y - b.y) / (TRAP.bottom - TRAP.top + 4)));
  });
  return clamp(room, 0.5 * Math.max(1, frame.scale), biggest(frame));
}

/** The one that snaps, and the size every trap is painted at. */
export const biggest = (frame: SceneFrame): number => 1.18 * clamp(frame.scale, 0.84, 1.7);

/** Before anybody plays: one trap, as big as the table. */
export function heroPlace({ width, base, head, room }: SceneFrame): Point & { k: number } {
  const k = Math.min(2.6, (room - 60) / (TRAP.bottom - TRAP.top), (width * 0.62) / (TRAP.right - TRAP.left));
  return { x: width / 2, y: (head + base) / 2 + (-(TRAP.top + TRAP.bottom) / 2) * k, k };
}

export interface FingerEnd {
  words: { x: number; y: number; width: number; height: number };
  slip: { left: number; width: number; bottom: number; maxHeight: number };
}

/** The trap stays where the finger was: what there is to read goes to the other side of it. */
export function endPlace(frame: SceneFrame, at: Point): FingerEnd {
  const { width, height, head, base, room, low, wide } = frame;
  const words = wide ? 60 : low ? 62 : 92 * Math.min(1.5, Math.max(1, frame.scale));
  const paper = low || wide ? 88 : 100;
  if (wide) {
    const left = at.x > width / 2;
    const free = (left ? at.x : width - at.x) - TIP - 24;
    const across = Math.min(free, 420);
    const x = left ? 12 : width - 12 - across;
    const top = head + Math.max(4, (room - words - paper - 8) / 2);
    return { words: { x, y: top, width: across, height: words }, slip: { left: x, width: across, bottom: height - (top + words + 8 + paper), maxHeight: room - 12 } };
  }
  const across = Math.min(width - 24, 620);
  const x = (width - across) / 2;
  const above = at.y > head + room / 2;
  // Between the edge and the finger, nearer the edge.
  const top = above ? head + 10 : base - 10 - paper - 8 - words;
  const free = above ? at.y - TIP - head : base - at.y - TIP;
  return { words: { x, y: top, width: across, height: words }, slip: { left: x, width: across, bottom: height - (top + words + 8 + paper), maxHeight: free - 12 } };
}

/** The tiles of the kitchen floor: a whole number across. */
export function tiles({ width, height, head }: SceneFrame): string {
  const count = Math.max(4, Math.round(width / 66));
  const size = width / count;
  let d = "";
  for (let y = -1; head + y * size > -size; y--) d += row(y);
  for (let y = 0; head + y * size < height; y++) d += row(y);
  return d;

  function row(y: number): string {
    let line = "";
    for (let x = 0; x < count; x++) if ((x + y) % 2 === 0) line += `M${(x * size).toFixed(1)} ${(head + y * size).toFixed(1)}h${size.toFixed(1)}v${size.toFixed(1)}h${(-size).toFixed(1)}z`;
    return line;
  }
}

/** An iPhone follows five touches at once. The sixth makes it drop them all. */
export const IPHONE_FINGERS = 5;
export const tooManyFor = (players: number, iphone: boolean): boolean => players > (iphone ? IPHONE_FINGERS : FINGER_MAX);
