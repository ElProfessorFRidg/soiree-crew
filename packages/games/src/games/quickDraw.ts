// O-63 Quick Draw, pass-the-phone mode: the drawer sees a word, draws it against the clock, the others
// shout guesses; the drawer taps who found it. Online play reuses this engine with a remote DrawingTransport.

import {
  addPenalties,
  addToOrder,
  currentPlayer,
  removeFromOrder,
  withPlayer,
  type EndReason,
  type GameLevel,
  type PenaltyLedger,
  type PenaltyLine,
  type Player,
  type TurnOrder,
} from "../core";
import type { DrawWordContent } from "../content/types";
import { leveledDeck, type LastSeen, type LeveledItem } from "../deck";
import type { Random } from "../random";

export const QUICK_DRAW_TIME_MS: Readonly<Record<GameLevel, number>> = { normal: 75_000, hard: 60_000, extreme: 45_000 };
/** Nobody found it in time: the drawer pays. */
export const QUICK_DRAW_SIPS: Readonly<Record<GameLevel, number>> = { normal: 2, hard: 2, extreme: 3 };
export const QUICK_DRAW_MIN_PLAYERS = 3;
/** The drawer may swap a word they cannot draw, once per turn. */
export const QUICK_DRAW_SWAPS = 1;

export type QuickDrawPhase = "ready" | "drawing" | "found" | "timeUp" | "end";

export interface QuickDrawState {
  level: GameLevel;
  order: TurnOrder;
  /** Who draws this word, still set if they left on the result. */
  drawerId: string | null;
  roster: Player[];
  words: LeveledItem<string>[];
  content: DrawWordContent;
  word: string;
  swapsLeft: number;
  phase: QuickDrawPhase;
  elapsedMs: number;
  timeLimitMs: number;
  guesserId: string | null;
  /** Each player draws this many times. */
  turnsEach: number;
  /** Turns finished per player. The game ends when everyone still at the table has had theirs. */
  drawn: Readonly<Record<string, number>>;
  /** Goes up with every new word, also when the drawer left and the phase stayed "ready". */
  turnNumber: number;
  scores: Readonly<Record<string, number>>;
  ledger: PenaltyLedger;
  lastPenalties: PenaltyLine[];
  endReason: EndReason | null;
}

export type QuickDrawAction =
  | { type: "swapWord" }
  | { type: "start" }
  | { type: "tick"; deltaMs: number }
  | { type: "found"; guesserId: string }
  /** The wrong name was touched: the points and the turn are given back, and the clock goes on from where it was. */
  | { type: "undoFound" }
  | { type: "next" }
  | { type: "removePlayer"; playerId: string }
  | { type: "addPlayer"; player: Player }
  | { type: "stop" };

function drawWord(state: Pick<QuickDrawState, "words" | "content" | "level">, rng: Random): { word: string; words: LeveledItem<string>[] } {
  let words = state.words;
  if (words.length === 0) words = leveledDeck(state.content, state.level, null, rng);
  const [first, ...rest] = words;
  return { word: first?.value ?? "", words: rest };
}

export function createQuickDraw(options: { players: Player[]; level: GameLevel; content: DrawWordContent; turnsEach?: number; rng: Random; seen?: LastSeen<string> }): QuickDrawState {
  const base = { words: leveledDeck(options.content, options.level, null, options.rng, "", options.seen), content: options.content, level: options.level };
  const drawn = drawWord(base, options.rng);
  const enough = options.players.length >= QUICK_DRAW_MIN_PLAYERS;
  return {
    level: options.level,
    order: { players: [...options.players], turn: 0 },
    drawerId: options.players[0]?.id ?? null,
    roster: [...options.players],
    words: drawn.words,
    content: options.content,
    word: drawn.word,
    swapsLeft: QUICK_DRAW_SWAPS,
    phase: enough ? "ready" : "end",
    elapsedMs: 0,
    timeLimitMs: QUICK_DRAW_TIME_MS[options.level],
    guesserId: null,
    turnsEach: options.turnsEach ?? 1,
    drawn: {},
    turnNumber: 1,
    scores: {},
    ledger: {},
    lastPenalties: [],
    endReason: enough ? null : "notEnoughPlayers",
  };
}

export function timeLeftMs(state: QuickDrawState): number {
  return Math.max(0, state.timeLimitMs - state.elapsedMs);
}

/** The seat of whoever has drawn least, in seat order after the last drawer. Null when everyone has had their turns. */
function nextSeat({ order: { players, turn }, drawerId, turnsEach }: QuickDrawState, drawn: QuickDrawState["drawn"]): number | null {
  // When the drawer left, the turn already points at the player after them.
  const from = players[turn]?.id === drawerId ? turn + 1 : turn;
  let next: { seat: number; turns: number } | null = null;
  for (let step = 0; step < players.length; step++) {
    const seat = (from + step) % players.length;
    const turns = drawn[(players[seat] as Player).id] ?? 0;
    if (turns < turnsEach && (!next || turns < next.turns)) next = { seat, turns };
  }
  return next?.seat ?? null;
}

/** Who draws after this turn, or null when it is the last one. */
export function nextDrawer(state: QuickDrawState): Player | null {
  const open = state.phase === "ready" || state.phase === "drawing";
  const seat = nextSeat(state, open && state.drawerId !== null ? countTurn(state, state.drawerId) : state.drawn);
  return seat === null ? null : (state.order.players[seat] ?? null);
}

/**
 * Hands the pen to whoever has drawn least, in seat order after the last drawer, or ends the game when
 * everyone has had their turns. Counting per person keeps this right when someone leaves or joins.
 */
function passPen(state: QuickDrawState, rng: Random): QuickDrawState {
  const { players } = state.order;
  const seat = nextSeat(state, state.drawn);
  if (seat === null) return { ...state, phase: "end", endReason: "completed", lastPenalties: [] };
  const { word, words } = drawWord(state, rng);
  return {
    ...state,
    order: { players, turn: seat },
    drawerId: (players[seat] as Player).id,
    turnNumber: state.turnNumber + 1,
    word,
    words,
    swapsLeft: QUICK_DRAW_SWAPS,
    phase: "ready",
    elapsedMs: 0,
    guesserId: null,
    lastPenalties: [],
    endReason: null,
  };
}

/** The turn counts as soon as it is decided, so a drawer who leaves on the result has had it. */
function countTurn(state: QuickDrawState, drawerId: string): QuickDrawState["drawn"] {
  return { ...state.drawn, [drawerId]: (state.drawn[drawerId] ?? 0) + 1 };
}

export function quickDrawReducer(state: QuickDrawState, action: QuickDrawAction, rng: Random): QuickDrawState {
  if (state.phase === "end" && action.type !== "addPlayer") return state;
  switch (action.type) {
    case "swapWord": {
      if (state.phase !== "ready" || state.swapsLeft <= 0) return state;
      const drawn = drawWord(state, rng);
      return { ...state, word: drawn.word, words: drawn.words, swapsLeft: state.swapsLeft - 1 };
    }
    case "start":
      return state.phase === "ready" ? { ...state, phase: "drawing", elapsedMs: 0 } : state;
    case "tick": {
      if (state.phase !== "drawing" || action.deltaMs <= 0) return state;
      const elapsedMs = Math.min(state.timeLimitMs, state.elapsedMs + action.deltaMs);
      if (elapsedMs < state.timeLimitMs) return { ...state, elapsedMs };
      const drawer = currentPlayer(state.order);
      if (!drawer) return state;
      const lines = [{ playerId: drawer.id, sips: QUICK_DRAW_SIPS[state.level] }];
      return { ...state, elapsedMs, phase: "timeUp", drawn: countTurn(state, drawer.id), ledger: addPenalties(state.ledger, lines), lastPenalties: lines };
    }
    case "found": {
      if (state.phase !== "drawing") return state;
      const drawer = currentPlayer(state.order);
      if (!drawer || drawer.id === action.guesserId || !state.order.players.some((p) => p.id === action.guesserId)) return state;
      // A point each: the one who found it and the one who drew it well enough.
      const scores = { ...state.scores, [action.guesserId]: (state.scores[action.guesserId] ?? 0) + 1, [drawer.id]: (state.scores[drawer.id] ?? 0) + 1 };
      return { ...state, phase: "found", guesserId: action.guesserId, drawn: countTurn(state, drawer.id), scores, lastPenalties: [] };
    }
    case "undoFound": {
      const { drawerId, guesserId, scores, drawn } = state;
      // Without the person who was drawing there is nothing to go back to.
      if (state.phase !== "found" || !drawerId || !guesserId || currentPlayer(state.order)?.id !== drawerId) return state;
      const less = (tally: Readonly<Record<string, number>>, id: string) => ({ ...tally, [id]: Math.max(0, (tally[id] ?? 0) - 1) });
      return { ...state, phase: "drawing", guesserId: null, scores: less(less(scores, guesserId), drawerId), drawn: less(drawn, drawerId) };
    }
    case "next":
      return state.phase === "found" || state.phase === "timeUp" ? passPen(state, rng) : state;
    case "removePlayer": {
      const wasDrawer = currentPlayer(state.order)?.id === action.playerId;
      const order = removeFromOrder(state.order, action.playerId);
      if (order.players.length < QUICK_DRAW_MIN_PLAYERS) return { ...state, order, phase: "end", endReason: "notEnoughPlayers" };
      // The drawer left: the next player gets a new word, the unfinished drawing does not count.
      if (wasDrawer && state.phase !== "found" && state.phase !== "timeUp") return passPen({ ...state, order }, rng);
      return { ...state, order };
    }
    case "addPlayer": {
      if (state.order.players.some((p) => p.id === action.player.id)) return state;
      const order = addToOrder(state.order, action.player);
      const roster = withPlayer(state.roster, action.player);
      if (state.phase === "end" && state.endReason === "notEnoughPlayers" && order.players.length >= QUICK_DRAW_MIN_PLAYERS) {
        return passPen({ ...state, order, roster }, rng);
      }
      return { ...state, order, roster };
    }
    case "stop":
      return { ...state, phase: "end", endReason: "stopped" };
  }
}
