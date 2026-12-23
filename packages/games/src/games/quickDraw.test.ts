import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { players } from "../testing";
import { QUICK_DRAW_SIPS, QUICK_DRAW_TIME_MS, createQuickDraw, nextDrawer, quickDrawReducer, timeLeftMs, type QuickDrawAction, type QuickDrawState } from "./quickDraw";

const content = { normal: ["a cat", "a hat", "a bat"], hard: ["a map"], extreme: ["an idea"] };
const rng = seededRandom(61);
const act = (state: QuickDrawState, ...actions: QuickDrawAction[]) => actions.reduce((s, a) => quickDrawReducer(s, a, rng), state);
const start = (count = 3) => createQuickDraw({ players: players(count), level: "normal", content, rng: seededRandom(4) });

describe("Quick Draw", () => {
  it("needs three players", () => {
    expect(start(2).phase).toBe("end");
  });

  it("lets the drawer swap the word once, before the clock starts", () => {
    let state = start();
    const first = state.word;
    state = act(state, { type: "swapWord" });
    expect(state.word).not.toBe(first);
    expect(act(state, { type: "swapWord" })).toBe(state);
  });

  it("gives a point to the guesser and the drawer", () => {
    const state = act(start(), { type: "start" }, { type: "tick", deltaMs: 10_000 }, { type: "found", guesserId: "p2" });
    expect(state.phase).toBe("found");
    expect(state.scores).toEqual({ p1: 1, p2: 1 });
    expect(act(start(), { type: "start" }, { type: "found", guesserId: "p1" }).phase).toBe("drawing");
  });

  it("charges the drawer when time runs out", () => {
    const state = act(start(), { type: "start" }, { type: "tick", deltaMs: QUICK_DRAW_TIME_MS.normal });
    expect(state.phase).toBe("timeUp");
    expect(timeLeftMs(state)).toBe(0);
    expect(state.lastPenalties).toEqual([{ playerId: "p1", sips: QUICK_DRAW_SIPS.normal }]);
  });

  it("passes the pen and ends once everyone has drawn", () => {
    let state = start();
    for (let i = 0; i < 3; i++) state = act(state, { type: "start" }, { type: "tick", deltaMs: QUICK_DRAW_TIME_MS.normal }, { type: "next" });
    expect(state.phase).toBe("end");
    expect(state.ledger).toEqual({ p1: 2, p2: 2, p3: 2 });
  });

  it("gives the next player a fresh word when the drawer leaves mid-drawing", () => {
    let state = act(start(4), { type: "start" });
    state = act(state, { type: "removePlayer", playerId: "p1" });
    expect(state.phase).toBe("ready");
    expect(state.order.players[state.order.turn]?.id).toBe("p2");
    expect(state.elapsedMs).toBe(0);
  });

  const drawerOf = (state: QuickDrawState) => state.order.players[state.order.turn]?.id;
  const timeUp: QuickDrawAction[] = [{ type: "start" }, { type: "tick", deltaMs: QUICK_DRAW_TIME_MS.normal }];

  it("lets everyone still there draw when someone who has drawn leaves", () => {
    let state = act(start(5), ...timeUp, { type: "next" }, ...timeUp, { type: "next" }, { type: "removePlayer", playerId: "p1" });
    const drew: (string | undefined)[] = [];
    while (state.phase !== "end") {
      drew.push(drawerOf(state));
      state = act(state, ...timeUp, { type: "next" });
    }
    expect(drew).toEqual(["p3", "p4", "p5"]);
    expect(state.endReason).toBe("completed");
  });

  it("does not skip anyone when the drawer leaves on the result", () => {
    const state = act(start(4), ...timeUp, { type: "removePlayer", playerId: "p1" }, { type: "next" });
    expect(drawerOf(state)).toBe("p2");
  });

  it("ends when the only player left to draw leaves, instead of giving someone a second turn", () => {
    let state = start(4);
    for (let i = 0; i < 3; i++) state = act(state, ...timeUp, { type: "next" });
    state = act(state, { type: "removePlayer", playerId: "p4" });
    expect(state.phase).toBe("end");
    expect(state.endReason).toBe("completed");
  });

  it("takes a wrong name back: points, turn and clock", () => {
    const drawing = act(start(4), { type: "start" }, { type: "tick", deltaMs: 12_000 });
    const back = act(drawing, { type: "found", guesserId: "p3" }, { type: "undoFound" });
    expect(back).toMatchObject({ phase: "drawing", elapsedMs: 12_000, guesserId: null, drawn: { p1: 0 }, scores: { p1: 0, p3: 0 } });
    expect(act(back, { type: "found", guesserId: "p2" }).scores).toEqual({ p1: 1, p2: 1, p3: 0 });
    // The wrong one may have left since, the person who draws may not.
    expect(act(drawing, { type: "found", guesserId: "p3" }, { type: "removePlayer", playerId: "p3" }, { type: "undoFound" }).phase).toBe("drawing");
    expect(act(drawing, { type: "found", guesserId: "p3" }, { type: "removePlayer", playerId: "p1" }, { type: "undoFound" }).phase).toBe("found");
    expect(act(drawing, { type: "undoFound" })).toBe(drawing);
  });

  it("says who draws next, before and after the turn is decided", () => {
    let state = start(4);
    const said: (string | undefined)[] = [];
    while (state.phase !== "end") {
      const before = nextDrawer(state)?.id;
      state = act(state, ...timeUp);
      expect(nextDrawer(state)?.id).toBe(before);
      said.push(before);
      state = act(state, { type: "next" });
      if (before) expect(drawerOf(state)).toBe(before);
    }
    expect(said).toEqual(["p2", "p3", "p4", undefined]);
    // They leave on the result: whoever sat after them is still the one.
    expect(nextDrawer(act(start(4), ...timeUp, { type: "removePlayer", playerId: "p1" }))?.id).toBe("p2");
  });

  it("plays two full rounds in seat order", () => {
    let state = createQuickDraw({ players: players(3), level: "normal", content, turnsEach: 2, rng: seededRandom(4) });
    const drew: (string | undefined)[] = [];
    while (state.phase !== "end") {
      drew.push(drawerOf(state));
      state = act(state, ...timeUp, { type: "next" });
    }
    expect(drew).toEqual(["p1", "p2", "p3", "p1", "p2", "p3"]);
  });

  it("numbers each turn, so the screen hides the new word when the drawer is replaced", () => {
    const state = start(4);
    expect(act(state, { type: "removePlayer", playerId: "p1" }).turnNumber).not.toBe(state.turnNumber);
  });
});
