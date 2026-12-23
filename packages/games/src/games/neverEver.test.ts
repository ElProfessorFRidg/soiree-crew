import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { players } from "../testing";
import { NEVER_EVER_SIPS, createNeverEver, neverEverReducer } from "./neverEver";

const content = { normal: ["n1", "n2", "n3"], hard: ["h1", "h2"], extreme: ["e1", "e2", "e3", "e4"] };
const start = (level: "normal" | "hard" | "extreme" = "normal", count = 4) =>
  createNeverEver({ players: players(count), level, content, rng: seededRandom(8) });

describe("Not Once", () => {
  it("plays the unfiltered deck at Extreme, mostly from its own cards", () => {
    const state = start("extreme");
    const all = [state.card!, ...state.deck];
    expect(all.filter((c) => c.level === "extreme").length).toBeGreaterThanOrEqual(all.length / 2);
    expect(all.every((c) => c.level === "extreme" || c.level === "hard")).toBe(true);
  });

  it("charges whoever owned up when the next card is drawn", () => {
    let state = neverEverReducer(start(), { type: "toggle", playerId: "p2" });
    state = neverEverReducer(state, { type: "toggle", playerId: "p4" });
    state = neverEverReducer(state, { type: "toggle", playerId: "p4" });
    state = neverEverReducer(state, { type: "next" });
    expect(state.lastPenalties).toEqual([{ playerId: "p2", sips: NEVER_EVER_SIPS.normal }]);
    expect(state.guilty).toEqual([]);
    expect(state.order.turn).toBe(1);
  });

  it("charges them once when the traps open, not again with the next card or when the game is stopped", () => {
    const opened = neverEverReducer(neverEverReducer(start(), { type: "toggle", playerId: "p2" }), { type: "open" });
    expect(opened.phase).toBe("fallen");
    expect(opened.ledger).toEqual({ p2: NEVER_EVER_SIPS.normal });
    expect(neverEverReducer(opened, { type: "toggle", playerId: "p3" })).toBe(opened);
    const next = neverEverReducer(opened, { type: "next" });
    expect(next).toMatchObject({ phase: "card", guilty: [], ledger: { p2: NEVER_EVER_SIPS.normal }, confessions: { p2: 1 }, order: { turn: 1 } });
    expect(neverEverReducer(opened, { type: "stop" }).ledger).toEqual({ p2: NEVER_EVER_SIPS.normal });
  });

  it("does not open anything when nobody owned up", () => {
    const state = start();
    expect(neverEverReducer(state, { type: "open" })).toBe(state);
  });

  it("does not charge a card twice when the game reopens after a departure", () => {
    let state = neverEverReducer(neverEverReducer(start("normal", 3), { type: "toggle", playerId: "p2" }), { type: "open" });
    state = neverEverReducer(state, { type: "removePlayer", playerId: "p3" });
    state = neverEverReducer(state, { type: "addPlayer", player: players(4)[3]! });
    expect(state.phase).toBe("card");
    expect(neverEverReducer(state, { type: "next" }).ledger).toEqual({ p2: NEVER_EVER_SIPS.normal });
  });

  it("ends after the last card", () => {
    let state = start();
    for (let i = 0; i < 3; i++) state = neverEverReducer(state, { type: "next" });
    expect(state.phase).toBe("end");
    expect(state.endReason).toBe("completed");
  });

  it("forgets the toggle of a player who leaves, and ends below three players", () => {
    let state = neverEverReducer(start(), { type: "toggle", playerId: "p3" });
    state = neverEverReducer(state, { type: "removePlayer", playerId: "p3" });
    expect(state.guilty).toEqual([]);
    state = neverEverReducer(state, { type: "removePlayer", playerId: "p2" });
    expect(state.phase).toBe("end");
    expect(state.endReason).toBe("notEnoughPlayers");
  });

  it("scores the current card when the game is stopped", () => {
    let state = neverEverReducer(start(), { type: "toggle", playerId: "p1" });
    state = neverEverReducer(state, { type: "stop" });
    expect(state.ledger.p1).toBe(NEVER_EVER_SIPS.normal);
  });

  it("skips nobody when the reader leaves once the card is paid", () => {
    let state = neverEverReducer(start(), { type: "toggle", playerId: "p3" });
    state = neverEverReducer(state, { type: "open" });
    state = neverEverReducer(state, { type: "removePlayer", playerId: "p1" });
    state = neverEverReducer(state, { type: "next" });
    expect(state.order.players[state.order.turn]?.id).toBe("p2");
    state = neverEverReducer(state, { type: "next" });
    expect(state.order.players[state.order.turn]?.id).toBe("p3");
  });

  it("lists who pays in the order of the table, whoever owned up first", () => {
    let state = neverEverReducer(start(), { type: "toggle", playerId: "p4" });
    state = neverEverReducer(state, { type: "toggle", playerId: "p1" });
    state = neverEverReducer(state, { type: "open" });
    expect(state.lastPenalties.map((l) => l.playerId)).toEqual(["p1", "p4"]);
  });
});
