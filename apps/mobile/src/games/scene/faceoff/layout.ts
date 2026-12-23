import type { SceneFrame } from "../frame";

/** A raised fist with its cards, in its own units: it stands on 0, the tip of its card is up there. */
export const FIST = { tall: 340, half: 154, tips: -186 } as const;
/** The same one after the hit. */
export const WRECK = { tall: 96 } as const;

export interface SideBox {
  /** Middle of this half of the screen, and how it is turned: each player reads their own from their end of the phone. */
  cx: number;
  cy: number;
  turn: number;
}

export interface FaceLayout {
  /** One half, before it is turned: `span` across, `deep` from the edge of its player to the middle of the phone. */
  span: number;
  deep: number;
  sides: readonly [SideBox, SideBox];
  middle: { x: number; y: number };
  /** Held sideways the two are left and right. */
  across: boolean;
  k: number;
  /** From the edge to where a fist starts, when there is more room than it needs. */
  foot: number;
  /** How far the winner goes over the middle. */
  push: number;
  /** The half that lost, from the edge: paper, wreck, then the cards and the words. */
  slip: { left: number; width: number; bottom: number; maxHeight: number };
  wreck: number;
  /** The paper hides the cuff of the wreck. */
  covered: boolean;
  row: { top: number; height: number };
}

export function faceLayout(frame: SceneFrame): FaceLayout {
  const { width, head, base, low, wide } = frame;
  const top = head + (wide ? 4 : 6);
  const across = wide;
  const span = across ? base - top : width;
  const deep = across ? width / 2 : (base - top) / 2;
  const k = Math.min((deep - 6) / FIST.tall, (span - 16) / (2 * FIST.half), 1.3 * Math.max(1, frame.scale));
  const foot = Math.max(0, deep - 6 - FIST.tall * k);
  const paper = across ? 104 : low ? 88 : 96;
  const push = 20 * k;
  const wreck = paper + (low && !across ? 6 : 12);
  const above = push + 6;
  // Not wider than what it shows: on a tablet or held sideways the cards do not grow for ever.
  const height = Math.min(deep - wreck - WRECK.tall * k - above, 150 * k);
  const slip = Math.min(560, span - (across ? 12 : 24));
  return {
    span,
    deep,
    sides: across
      ? [{ cx: width / 4, cy: top + span / 2, turn: 90 }, { cx: (width * 3) / 4, cy: top + span / 2, turn: -90 }]
      : [{ cx: width / 2, cy: top + deep / 2, turn: 180 }, { cx: width / 2, cy: top + deep * 1.5, turn: 0 }],
    middle: { x: width / 2, y: across ? top + span / 2 : top + deep },
    across,
    k,
    foot,
    push,
    slip: { left: (span - slip) / 2, width: slip, bottom: low ? 4 : 7, maxHeight: deep - 40 },
    wreck,
    covered: low && !across,
    row: { top: deep - wreck - WRECK.tall * k - height, height },
  };
}

export interface Held {
  width: number;
  height: number;
  /** Turned around the wrist, in units and degrees. */
  turn: number;
}
/** Around this point the cards of a hand open. */
export const WRIST = -110;
const HOLD = { 1: { width: 118, height: 164, turns: [0] }, 2: { width: 108, height: 152, turns: [-19, 19] }, 3: { width: 98, height: 138, turns: [-32, 0, 32] } } as const;

/** How a fist holds `n` cards: every value whole, none under a finger. */
export function held(n: number): Held[] {
  const { width, height, turns } = HOLD[n === 1 ? 1 : n === 2 ? 2 : 3];
  return turns.map((turn) => ({ width, height, turn }));
}

export interface FallenCard {
  /** Its middle, across the half. */
  x: number;
  width: number;
  height: number;
  turn: number;
}

/** The losing cards beside the words, still in the order they were held. */
export function fallen(layout: FaceLayout, n: number): { cards: FallenCard[]; words: { x: number; width: number } } {
  const { span, row } = layout;
  const across = Math.min(span, 620);
  const apart = n === 3 ? 0.86 : 0.94;
  // The words keep almost half of the line.
  const height = Math.min(row.height * (n === 1 ? 0.94 : 0.86), (across * 0.54) / (0.72 * (1 + (n - 1) * apart)));
  const width = height * 0.72;
  const step = width * apart;
  const wide = width + (n - 1) * step;
  const words = Math.min(across - 36 - wide - 14, 330);
  const left = (span - (wide + 14 + words)) / 2;
  const turns = n === 1 ? [-6] : n === 2 ? [-7, 5] : [-8, 1, 8];
  return { cards: turns.map((turn, i) => ({ x: left + width / 2 + i * step, width, height, turn })), words: { x: left + wide + 14, width: words } };
}
