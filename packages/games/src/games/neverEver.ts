// O-56 Not Once (Never have I ever): read the card, whoever has done it owns up. Extreme is the unfiltered deck.

import {
  addPenalties,
  addToOrder,
  currentPlayer,
  inSeatOrder,
  nextTurn,
  removeFromOrder,
  withPlayer,
  type EndReason,
  type GameLevel,
  type PenaltyLedger,
  type PenaltyLine,
  type Player,
  type TurnOrder,
} from "../core";
import type { NeverEverContent } from "../content/types";
import { leveledDeck, type LastSeen, type LeveledItem } from "../deck";
import type { Random } from "../random";

export const NEVER_EVER_SIPS: Readonly<Record<GameLevel, number>> = { normal: 1, hard: 1, extreme: 2 };
export const NEVER_EVER_MIN_PLAYERS = 3;

export interface NeverEverState {
  level: GameLevel;
  /** The player whose turn it is reads the card aloud. */
  order: TurnOrder;
  roster: Player[];
  deck: LeveledItem<string>[];
  deckSize: number;
  card: LeveledItem<string> | null;
  /** Players who owned up to the current card. */
  guilty: string[];
  /** "fallen": those who owned up have paid, the table looks at them before the next card. */
  phase: "card" | "fallen" | "end";
  /** The reader left once the card was paid: the turn has already gone to the next one. */
  passed: boolean;
  ledger: PenaltyLedger;
  lastPenalties: PenaltyLine[];
  confessions: Readonly<Record<string, number>>;
  endReason: EndReason | null;
}

export type NeverEverAction =
  | { type: "toggle"; playerId: string }
  /** The table is done owning up: whoever did pays now. */
  | { type: "open" }
  | { type: "next" }
  | { type: "removePlayer"; playerId: string }
  | { type: "addPlayer"; player: Player }
  | { type: "stop" };

export function createNeverEver(options: {
  players: Player[];
  level: GameLevel;
  content: NeverEverContent;
  size?: number | null;
  rng: Random;
  seen?: LastSeen<string>;
}): NeverEverState {
  const [card, ...deck] = leveledDeck(options.content, options.level, options.size ?? null, options.rng, "", options.seen);
  const enough = options.players.length >= NEVER_EVER_MIN_PLAYERS && card !== undefined;
  return {
    level: options.level,
    order: { players: [...options.players], turn: 0 },
    roster: [...options.players],
    deck,
    deckSize: deck.length + (card ? 1 : 0),
    card: card ?? null,
    guilty: [],
    phase: enough ? "card" : "end",
    passed: false,
    ledger: {},
    lastPenalties: [],
    confessions: {},
    endReason: enough ? null : "notEnoughPlayers",
  };
}

function scoreCard(state: NeverEverState): Pick<NeverEverState, "ledger" | "lastPenalties" | "confessions"> {
  const lines = inSeatOrder(state.order.players, state.guilty.map((playerId) => ({ playerId, sips: NEVER_EVER_SIPS[state.level] })));
  const confessions = { ...state.confessions };
  for (const id of state.guilty) confessions[id] = (confessions[id] ?? 0) + 1;
  return { ledger: addPenalties(state.ledger, lines), lastPenalties: lines, confessions };
}

export function neverEverReducer(state: NeverEverState, action: NeverEverAction): NeverEverState {
  if (state.phase === "end" && action.type !== "addPlayer") return state;
  switch (action.type) {
    case "toggle": {
      if (state.phase !== "card") return state;
      if (!state.order.players.some((p) => p.id === action.playerId)) return state;
      const guilty = state.guilty.includes(action.playerId) ? state.guilty.filter((id) => id !== action.playerId) : [...state.guilty, action.playerId];
      return { ...state, guilty };
    }
    case "open":
      return state.phase === "card" && state.guilty.length > 0 ? { ...state, ...scoreCard(state), phase: "fallen" } : state;
    case "next": {
      const scored = { ...state, ...(state.phase === "card" ? scoreCard(state) : null), guilty: [], phase: "card" as const, passed: false };
      const [card, ...deck] = state.deck;
      if (!card) return { ...scored, card: null, phase: "end", endReason: "completed" };
      return { ...scored, card, deck, order: state.passed ? state.order : nextTurn(state.order) };
    }
    case "removePlayer": {
      const order = removeFromOrder(state.order, action.playerId);
      const guilty = state.guilty.filter((id) => id !== action.playerId);
      // Those who had already paid for this card do not pay again if somebody sits down in the empty place.
      if (order.players.length < NEVER_EVER_MIN_PLAYERS) return { ...state, order, guilty: state.phase === "card" ? guilty : [], phase: "end", endReason: "notEnoughPlayers" };
      const passed = state.passed || (state.phase === "fallen" && currentPlayer(state.order)?.id === action.playerId);
      return { ...state, order, guilty, passed };
    }
    case "addPlayer": {
      if (state.order.players.some((p) => p.id === action.player.id)) return state;
      const order = addToOrder(state.order, action.player);
      const reopened = state.phase === "end" && state.endReason === "notEnoughPlayers" && state.card !== null && order.players.length >= NEVER_EVER_MIN_PLAYERS;
      return { ...state, order, roster: withPlayer(state.roster, action.player), phase: reopened ? "card" : state.phase, passed: reopened ? false : state.passed, endReason: reopened ? null : state.endReason };
    }
    case "stop":
      return { ...state, ...(state.phase === "card" ? scoreCard(state) : null), guilty: [], phase: "end", endReason: "stopped" };
  }
}
