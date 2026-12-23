import { currentPlayer, gridIsOver, type MinefieldState, type PenaltyLine } from "@crew/games";

/** ms. A tile does the same for its first 200 ms whatever is under it. */
export const TILE = { sink: 200, open: 430, next: 220, last: 460 } as const;
/** `hidden`: in the middle of the flash, when the ground and the sign can change unseen. */
export const BOOM = { flash: 200, hidden: 265, blast: 290, slip: 610, dock: 810, length: 930, unlock: 880 } as const;
export const PAY = { wait: 420, slip: 120, dock: 330 } as const;
export const TURN = { dock: 240, mines: 200, between: 160 } as const;

/** What the table is being told. The engine already knows: this waits for the drawing to have shown it. */
export interface Step {
  state: MinefieldState;
  /** Everything was given: who gave, who takes, until somebody passes the turn on. */
  pay: { giverId: string; lines: PenaltyLine[] } | null;
  /** ms before the drawing says it, then before the buttons do. */
  lag: number;
  dock: number;
}

export const minesHidden = ({ grid }: MinefieldState): number[] => grid.mines.filter((m) => !grid.revealed[m]);
/** Mines nobody hit show up one after another, never for longer than half a second in all. */
export const mineGap = (count: number): number => Math.min(TURN.between, Math.floor(400 / Math.max(1, count)));

export function stepAfter(before: Step, state: MinefieldState, calm: boolean): Step {
  const last = before.state;
  const giverId = currentPlayer(last.order)?.id;
  if (state.phase === "end") return { state, pay: null, lag: 0, dock: 0 };
  const opened = state.gridNumber === last.gridNumber && state.grid !== last.grid && state.lastTile !== null;
  if (opened) {
    if (state.phase === "boom") return { state, pay: null, lag: calm ? 0 : BOOM.hidden, dock: calm ? 0 : BOOM.dock - BOOM.hidden };
    const same = state.phase === "reveal" || state.phase === "decide" ? currentPlayer(state.order)?.id === giverId : false;
    return { state, pay: null, lag: calm ? 0 : same ? TILE.sink : TILE.open, dock: calm || same ? 0 : dockAfterTurn(state) };
  }
  const given = last.phase === "give" && state.phase !== "give" && state.lastPenalties !== last.lastPenalties && state.lastPenalties.length > 0;
  if (given && giverId) return { state, pay: { giverId, lines: state.lastPenalties }, lag: calm ? 150 : PAY.wait, dock: calm ? 0 : PAY.dock };
  // Somebody sat down or left while the paper is on the table: it stays.
  const pay = state.lastPenalties === last.lastPenalties && state.phase === last.phase ? before.pay : null;
  const passed = currentPlayer(state.order)?.id !== giverId || state.gridNumber !== last.gridNumber;
  return { state, pay, lag: 0, dock: calm || !passed ? 0 : dockAfterTurn(state) };
}

/** The paper leaves, the next one plays. */
export const afterPay = (step: Step, calm: boolean): Step => ({ ...step, pay: null, lag: 0, dock: calm ? 0 : dockAfterTurn(step.state) });

const dockAfterTurn = (state: MinefieldState): number => (state.phase === "gridEnd" ? TURN.mines + minesHidden(state).length * mineGap(minesHidden(state).length) + 100 : TURN.dock);

/** Nothing left to open here: the way on is the next grid, or the end after the last one. */
export const lastGrid = ({ grids, gridNumber }: MinefieldState): boolean => grids !== null && gridNumber >= grids;
export const gridDone = (state: MinefieldState): boolean => gridIsOver(state.grid);
