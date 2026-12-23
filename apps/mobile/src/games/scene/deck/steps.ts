import type { BigDeckState, DrawnCard, PenaltyLine } from "@crew/games";

/** ms. */
export const DRAW = { length: 720, unlock: 700, dock: 650, names: 430 } as const;
export const TOSS = { length: 400, swiped: 280, dock: 380 } as const;
export const TEAR = { length: 460, slip: 340, dock: 560 } as const;
export const NAMES = { dock: 240 } as const;
export const CHARGE = { slip: 120, dock: 320 } as const;

/** The card that has just left the table, and how. */
export interface Gone {
  n: number;
  card: DrawnCard;
  way: "thrown" | "noted" | "torn" | "cleared";
}

/** What is on the table. The engine has already moved on to the next player: whoever pays keeps it until the next card. */
export interface DeckStep {
  state: BigDeckState;
  view: "draw" | "card" | "names" | "pay" | "end";
  /** Who took the last card, while they pay. */
  paid: { card: DrawnCard; lines: PenaltyLine[] } | null;
  /** Somebody broke the rule: it lands over whatever is there. */
  charge: PenaltyLine[] | null;
  gone: Gone | null;
  /** ms before the buttons say it. */
  dock: number;
}

export const firstStep = (state: BigDeckState): DeckStep => ({ state, view: state.phase === "end" ? "end" : state.current ? "card" : "draw", paid: null, charge: null, gone: null, dock: 0 });

const viewOf = (state: BigDeckState): DeckStep["view"] => (state.phase === "end" ? "end" : state.current ? "card" : "draw");

export function deckAfter(before: DeckStep, state: BigDeckState, namesAtOnce: (card: DrawnCard) => boolean): DeckStep {
  const last = before.state;
  const n = (before.gone?.n ?? 0) + 1;
  const penalised = state.lastPenalties !== last.lastPenalties && state.lastPenalties.length > 0;
  if (state.phase === "end" && state.endReason !== "completed") return { ...before, state, view: "end", paid: null, charge: null, gone: null, dock: 0 };
  // A rule broken touches neither the card nor the turn.
  if (penalised && state.current === last.current && state.deck === last.deck && state.order === last.order) return { ...before, state, charge: state.lastPenalties, dock: CHARGE.dock };
  if (last.current && !state.current) {
    const card = last.current;
    if (penalised) {
      const torn = card.card.kind === "dare";
      return { state, view: "pay", paid: { card, lines: state.lastPenalties }, charge: null, gone: null, dock: torn ? TEAR.dock : CHARGE.dock };
    }
    // Done, noted, or dropped because its player left.
    const left = !state.order.players.some((p) => p.id === card.playerId);
    return { state, view: viewOf(state), paid: null, charge: null, gone: { n, card, way: !left && card.card.kind === "rule" ? "noted" : "thrown" }, dock: TOSS.dock };
  }
  if (state.current && !last.current) {
    const { paid } = before;
    return { state, view: namesAtOnce(state.current) ? "names" : "card", paid: null, charge: null, gone: paid ? { n, card: paid.card, way: paid.card.card.kind === "dare" ? "torn" : "cleared" } : null, dock: DRAW.dock };
  }
  if (before.view === "end" && state.phase !== "end") return { ...firstStep(state), gone: before.gone };
  return { ...before, state };
}

/** The card was read: it makes room for the names. */
export const askNames = (step: DeckStep): DeckStep => (step.view === "card" ? { ...step, view: "names", dock: NAMES.dock } : step);
/** The paper of a broken rule goes away, the card underneath goes on. */
export const uncharged = (step: DeckStep): DeckStep => ({ ...step, charge: null, dock: 0 });
/** After the last card, once those who take have been told. */
export const lastPaid = (step: DeckStep): DeckStep => (step.view === "pay" && step.state.phase === "end" ? { ...step, view: "end", paid: null, dock: 0 } : step);
