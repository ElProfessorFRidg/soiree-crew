import { CRASH_FIRST_OUT_SIPS, CRASH_STAKE_CAP, msToReach, stillIn, type CrashState, type GameLevel, type PenaltyLine } from "@crew/games";
import { TABLE } from "../colours";

/** ms. The rocket leaves its pad on the last beat, so that the round starts with it in the air. */
export const BEAT = 700;
export const LIFT = 640;
/** `hidden`: under the flash, when the ground can change unseen. */
export const BANG = { flash: 100, hidden: 50, burst: 90, shout: 320, nose: 380, slip: 640, dock: 780, length: 960, lock: 950 } as const;
export const GIVEN = { slip: 80, dock: 200 } as const;

/** When the number stops growing. The rocket goes on. */
export const capMs = (level: GameLevel): number => msToReach(level, CRASH_STAKE_CAP[level]);

const HEATS = [0.45, 0.8, 1.1, 1.6, 2.3] as const;
export const HOTTEST = HEATS.length;
/** How bad the rocket looks: a matter of time only, it never tells when it will burst. */
export const heatAt = (level: GameLevel, ms: number): number => HEATS.filter((h) => ms >= h * capMs(level)).length;

/** The sky, one per sip at stake: from a calm day to the colour of danger. */
const SKIES = ["#1B6A98", "#2C5C94", "#4A4F86", "#6B4478", "#86385F", "#97344A", "#99332F", "#7A2A22"] as const;
const SKY_OF: Readonly<Record<GameLevel, readonly number[]>> = { normal: [0, 3, 6], hard: [0, 1, 3, 5, 6], extreme: [0, 1, 2, 3, 4, 5, 6, 7] };
export const skyAt = (level: GameLevel, stake: number): string => SKIES[SKY_OF[level][stake - 1] ?? 0]!;
export const NIGHT = "#0C1B26";
export const CALM = { wall: SKIES[0], dock: "#0B2C40", deep: TABLE.deep } as const;

/** What the table is being told: the engine is ahead of the drawing. */
export interface CrashStep {
  state: CrashState;
  lag: number;
  dock: number;
}

export const burst = ({ phase }: CrashState): boolean => phase === "crashed" || phase === "award";

export function crashAfter(before: CrashStep, state: CrashState, calm: boolean): CrashStep {
  if (calm || state.phase === "end") return { state, lag: 0, dock: 0 };
  if (burst(state) && !burst(before.state)) return { state, lag: BANG.hidden, dock: BANG.dock - BANG.hidden };
  if (before.state.phase === "award" && state.phase === "crashed") return { state, lag: 0, dock: GIVEN.dock };
  return { state, lag: 0, dock: 0 };
}

export interface Told {
  /** Still inside when it burst. */
  caught: string[];
  /** Pays for having left first, when others left too. */
  firstOut: string | null;
  lines: readonly PenaltyLine[];
}

/** Always the same one: a new list is a new bill, and every new bill clears the forfeits already drawn. */
const NO_LINES: readonly PenaltyLine[] = [];
const NOBODY: Told = { caught: [], firstOut: null, lines: NO_LINES };

/** Who pays, and why. Nothing while somebody still has sips to give: the paper falls once, with everybody on it. */
export function crashTold(state: CrashState): Told {
  if (!burst(state)) return NOBODY;
  const caught = stillIn(state).map((p) => p.id);
  const out = Object.entries(state.exits).filter(([id]) => state.players.some((p) => p.id === id));
  const first = out.length > 1 ? out.reduce((a, b) => (b[1].atMs < a[1].atMs ? b : a))[0] : null;
  const lines = state.phase === "award" ? NO_LINES : state.lastPenalties;
  return { caught, firstOut: first && lines.some((l) => l.playerId === first && l.sips === CRASH_FIRST_OUT_SIPS) ? first : null, lines };
}
