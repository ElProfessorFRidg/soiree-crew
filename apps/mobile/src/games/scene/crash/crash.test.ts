import { describe, expect, it } from "vitest";
import { crashReducer, createCrash, msToReach, seededRandom, stakeAt, type CrashAction, type CrashState, type GameLevel } from "@crew/games";
import { sceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { theSame } from "../same";
import { crashLayout, hullAt, ROCKET, tileUnder, tileWidth } from "./layout";
import { bigWords } from "../bigWords";
import { BANG, burst, capMs, crashAfter, crashTold, heatAt, HOTTEST, skyAt, type CrashStep } from "./steps";

const PHONES = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20], [1180, 820, 24, 20]] as const;
const LEVELS: readonly GameLevel[] = ["normal", "hard", "extreme"];
const cases = PHONES.flatMap(([width, height, top, bottom]) => [false, true].flatMap((drunk) => [2, 3, 5, 6, 8].map((seats) => ({ drunk, seats, frame: sceneFrame({ width, height, top, bottom, drunk }) })))).map((c) => ({ ...c, layout: crashLayout(c.frame, c.seats, c.drunk) }));

describe("the rocket and its names fit every screen", () => {
  it("gives everybody a tile a thumb can hit, inside the screen", () => {
    for (const { frame, layout, seats } of cases)
      for (let i = 0; i < seats; i++) {
        const at = layout.tiles.at(i);
        const width = tileWidth(layout.tiles, i, seats);
        expect(at.x).toBeGreaterThanOrEqual(16);
        expect(at.x + width).toBeLessThanOrEqual(frame.width - 16 + 0.5);
        expect(layout.base + at.y + layout.tiles.height).toBeLessThanOrEqual(frame.height - frame.bottom - 11);
        expect(layout.tiles.height).toBeGreaterThanOrEqual(frame.wide ? 54 : 64);
        expect(width).toBeGreaterThanOrEqual(120);
      }
  });

  it("knows whose tile is under a finger, and never gives one to two people", () => {
    for (const { layout, seats } of cases) {
      for (let i = 0; i < seats; i++) {
        const at = layout.tiles.at(i);
        for (const [dx, dy] of [[1, 1], [0.5, 0.5], [0, 0]] as const) expect(tileUnder(layout, seats, at.x + dx * tileWidth(layout.tiles, i, seats), layout.base + at.y + dy * layout.tiles.height)).toBe(i);
      }
      expect(tileUnder(layout, seats, layout.tiles.at(0).x + 20, layout.base - 30)).toBe(-1);
    }
  });

  it("keeps the tip under the header and the number over the names, from the pad to the top", () => {
    for (const { frame, layout } of cases)
      for (const ms of [0, 1_000, 5_000, 60_000]) {
        const y = hullAt(layout, ms, 6_000);
        expect(y + ROCKET.tip * layout.k).toBeGreaterThanOrEqual(frame.head);
        expect(y + ROCKET.hull * layout.k).toBeLessThanOrEqual(layout.base);
      }
  });

  it("leaves the names on the tower clear of the rocket", () => {
    for (const { layout, seats } of cases) {
      const { plates } = layout;
      expect(plates.x + plates.width).toBeLessThanOrEqual(layout.x - 80 * layout.k);
      expect(plates.y + (seats - 1) * plates.pitch + plates.height).toBeLessThanOrEqual(layout.pad);
    }
  });

  it("cuts a shout where it is the biggest, and never wider than its box", () => {
    for (const text of ["Crash à 3.", "Взрыв на 3.", "Rebentou em 3.", "Todo el mundo ha salido a tiempo."]) {
      const { size, lines } = bigWords(text, 346, 300, 190);
      expect(lines.join(" ")).toBe(text);
      expect(size).toBeGreaterThan(50);
      for (const line of lines) expect(textWidth(line, "numeral", size)).toBeLessThanOrEqual(346.5);
    }
  });
});

const PLAYERS = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase() }));
/** A round where these people leave at these times, played until it bursts. */
function play(level: GameLevel, exits: Record<string, number>, seed = 1): { state: CrashState; before: CrashState } {
  const rng = seededRandom(seed);
  let state = createCrash({ players: PLAYERS as never, level });
  let before = state;
  const go = (action: CrashAction) => {
    before = state;
    state = crashReducer(state, action, rng);
  };
  go({ type: "start" });
  state = { ...state, crashPoint: 4 };
  for (const [playerId, at] of Object.entries(exits).sort((a, b) => a[1] - b[1])) {
    if (at > state.elapsedMs) go({ type: "tick", deltaMs: at - state.elapsedMs });
    go({ type: "exit", playerId });
  }
  go({ type: "tick", deltaMs: msToReach(level, 4) });
  return { state, before };
}

describe("what the table is told", () => {
  it("says who was inside, and why the first one out pays too", () => {
    const { state } = play("normal", { a: 500, b: 900 });
    const told = crashTold(state);
    expect(told.caught).toEqual(["c", "d"]);
    expect(told.firstOut).toBe("a");
    expect(told.lines.map((l) => l.playerId).sort()).toEqual(["a", "c", "d"]);
  });

  it("says nothing of a first one out when they left alone", () => {
    expect(crashTold(play("normal", { a: 500 }).state).firstOut).toBeNull();
  });

  it("waits for the one who gives, then tells everything at once", () => {
    const { state } = play("extreme", { a: 500, b: 900 });
    expect(state.phase).toBe("award");
    expect(crashTold(state).lines).toEqual([]);
    // The same list each time: a new one is a new bill, and the scene would draw itself for ever.
    expect(crashTold(state).lines).toBe(crashTold(state).lines);
    const given = crashReducer(state, { type: "award", targetId: "c" }, seededRandom(1));
    expect(crashTold(given).lines.length).toBeGreaterThan(0);
  });

  it("follows a player who leaves the table after the burst", () => {
    const { state } = play("normal", { a: 500, b: 900 });
    const told = crashTold(crashReducer(state, { type: "removePlayer", playerId: "a" }, seededRandom(1)));
    expect(told.caught).toEqual(["c", "d"]);
    expect(told.firstOut).not.toBe("a");
  });

  it("changes the ground under the flash, the buttons once it is over, and all at once in calm mode", () => {
    const { state, before } = play("normal", {});
    const step: CrashStep = { state: before, lag: 0, dock: 0 };
    const next = crashAfter(step, state, false);
    expect(burst(next.state)).toBe(true);
    expect(next.lag).toBeLessThan(BANG.flash);
    expect(next.lag + next.dock).toBe(BANG.dock);
    expect(BANG.lock).toBeGreaterThanOrEqual(900);
    expect(crashAfter(step, state, true)).toEqual({ state, lag: 0, dock: 0 });
  });

  it("only the time says how bad the rocket looks, and it gets there before the number stops for long", () => {
    for (const level of LEVELS) {
      const heats = Array.from({ length: 40 }, (_, i) => heatAt(level, (i * capMs(level)) / 10));
      expect(heats[0]).toBe(0);
      expect(heats.at(-1)).toBe(HOTTEST);
      heats.reduce((a, b) => (expect(b).toBeGreaterThanOrEqual(a), b));
    }
  });

  it("has a sky for every number of the level, all different", () => {
    for (const level of LEVELS) {
      const top = stakeAt(level, 1e9);
      expect(new Set(Array.from({ length: top }, (_, i) => skyAt(level, i + 1))).size).toBe(top);
    }
  });

  it("keeps the first one out apart from a crowd that takes as much", () => {
    const line = (id: string, why?: string) => ({ player: { id }, offer: { kind: "sips_or_forfeit", sips: 1 }, forfeit: null, why }) as never;
    expect(theSame([line("a", "Premier dehors"), line("b"), line("c"), line("d")]).same).toHaveLength(3);
  });
});
