import type { FaceOffResult, FaceOffState, PlayingCard } from "@crew/games";

/** ms. Both pull back, the cards turn, and they hit each other. */
export const HIT = 400;
export const BLOW = { flip: 110, pull: 190, word: HIT + 170, slip: HIT + 250, dock: HIT + 380, length: HIT + 560, lock: HIT + 520 } as const;
/** The old hands go down, the new ones come up face down. */
export const RISE = { length: 480, lock: 400 } as const;

export interface FaceStep {
  state: FaceOffState;
  /** One round: a pair of hands. */
  leg: number;
  /** What lay there before: it leaves while the new hands come. */
  before: { hands: FaceOffState["hands"]; result: FaceOffResult } | null;
  /** ms before the ground knows who lost, then before the buttons do. */
  lag: number;
  dock: number;
}

export function faceAfter(step: FaceStep, state: FaceOffState, calm: boolean): FaceStep {
  const was = step.state;
  if (state.phase === "revealed" && was.phase === "hidden") return { ...step, state, lag: calm ? 0 : HIT, dock: calm ? 0 : BLOW.dock - HIT };
  if (state.phase === "hidden" && was.phase === "revealed" && was.result) return { state, leg: step.leg + 1, before: { hands: was.hands, result: was.result }, lag: 0, dock: 0 };
  return { ...step, state, lag: 0, dock: 0 };
}

/** Who went down, by side: 0 is the top of the phone. A tie takes both. */
export function beaten(result: FaceOffResult | null, topId: string | undefined): readonly [boolean, boolean] {
  if (!result) return [false, false];
  if (!result.loserId) return [true, true];
  return result.loserId === topId ? [true, false] : [false, true];
}

/** Only the total settles a hand of several cards; with one, the card says it all. */
export const showsTotal = (hand: readonly PlayingCard[]): boolean => hand.length > 1;
