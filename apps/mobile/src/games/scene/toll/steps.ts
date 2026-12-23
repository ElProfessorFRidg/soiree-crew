import type { TollResult, TollRoadState } from "@crew/games";

/** ms. The card turns first, then the boom tells. */
export const TURN = { back: 40, half: 170, face: 360 } as const;
/** Guessed right: held long enough to be read, then the next gate comes by itself. */
export const PASS = { tick: 260, boom: 250, word: 300, hold: 820, calm: 900 } as const;
/** Missed: the boom starts to lift, and comes down on the roof. */
export const SMASH = { lift: 280, hit: 530, word: 570, slip: 660, dock: 790, length: 960, lock: 950 } as const;
/** The end of the road. */
export const AWAY = { boom: 280, go: 400, flags: 520, word: 560, slip: 660, dock: 790, length: 960, lock: 950 } as const;
/** From one gate to the next. */
export const COME = { length: 640, lock: 480 } as const;

export type Verdict = "hit" | "miss" | "road" | "barrier";
export const verdictOf = (r: TollResult): Verdict => r.arrived ?? (r.hit ? "hit" : "miss");

/** How the car got to where it stands. */
export type Came = "start" | "next" | "back" | "driver";

export interface TollStep {
  state: TollRoadState;
  /** One stop at one gate. */
  leg: number;
  came: Came;
  /** What the gate before showed. */
  before: TollResult | null;
  /** ms before the ground and the gantry know, then before the buttons do. */
  lag: number;
  dock: number;
}

export function tollAfter(step: TollStep, state: TollRoadState, calm: boolean): TollStep {
  const was = step.state;
  if (state.phase === "result" && was.phase === "guess" && state.lastResult) {
    const verdict = verdictOf(state.lastResult);
    if (calm) return { ...step, state, lag: 0, dock: 0 };
    if (verdict === "hit") return { ...step, state, lag: PASS.tick, dock: 0 };
    const lag = verdict === "miss" ? SMASH.hit : PASS.tick;
    return { ...step, state, lag, dock: SMASH.dock - lag };
  }
  const still = { ...step, state, lag: 0, dock: 0 };
  if (state.phase !== "guess") return still;
  const driver = (s: TollRoadState) => s.order.players[s.order.turn]?.id;
  if (was.phase === "result" && was.lastResult) return { ...still, leg: step.leg + 1, before: was.lastResult, came: was.lastResult.arrived || driver(was) !== driver(state) ? "driver" : was.lastResult.hit ? "next" : "back" };
  // Whoever was driving left the table.
  if (driver(was) !== driver(state)) return { ...still, leg: step.leg + 1, before: null, came: "driver" };
  return still;
}

/** Who starts once this road is over: the same as the engine, or nobody. */
export function driverAfter({ order, arrived }: TollRoadState): { id: string; name: string } | null {
  const { players, turn } = order;
  for (let i = 1; i < players.length; i++) {
    const next = players[(turn + i) % players.length]!;
    if (!arrived.includes(next.id)) return next;
  }
  return null;
}

export type Lamp = "done" | "here" | "bad" | "ahead";
/** The five gates over the road. After a miss they are all to be passed again. */
export function lampsOf({ phase, checkpoint, lastResult }: TollRoadState, count: number): Lamp[] {
  const r = phase === "result" ? lastResult : null;
  return Array.from({ length: count }, (_, i): Lamp => {
    if (!r) return i < checkpoint ? "done" : i === checkpoint ? "here" : "ahead";
    if (r.arrived === "road") return "done";
    if (i === r.checkpoint) return r.hit ? "done" : r.arrived ? "here" : "bad";
    return r.hit || r.arrived ? (i < r.checkpoint ? "done" : "ahead") : "ahead";
  });
}
