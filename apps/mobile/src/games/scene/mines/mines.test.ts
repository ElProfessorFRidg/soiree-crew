import { describe, expect, it } from "vitest";
import { GRID_TILES, createMinefield, minefieldReducer, seededRandom, type MinefieldState } from "@crew/games";
import { sceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { boardsIn, minesLayout, tileAt, wreckage } from "./layout";
import { afterPay, BOOM, lastGrid, mineGap, PAY, stepAfter, TILE, type Step } from "./steps";

const PHONES = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20], [1180, 820, 24, 20]] as const;
const layouts = PHONES.flatMap(([width, height, top, bottom]) =>
  [false, true].map((drunk) => {
    const frame = sceneFrame({ width, height, top, bottom, drunk });
    return { frame, layout: minesLayout(frame) };
  }),
);

describe("the minefield fits every screen", () => {
  it("keeps the tiles inside the field, big enough for a thumb, above the dock", () => {
    for (const { frame, layout } of layouts) {
      const { field, tile, cut, sign } = layout;
      const last = tileAt(layout, GRID_TILES - 1);
      expect(tileAt(layout, 0).x).toBeGreaterThanOrEqual(field.x);
      expect(last.x + tile.width).toBeLessThanOrEqual(field.x + field.width);
      expect(last.y + tile.height).toBeLessThanOrEqual(field.y + field.height);
      expect(field.x).toBeGreaterThanOrEqual(0);
      expect(field.x + field.width).toBeLessThanOrEqual(frame.width);
      expect(field.y + field.height).toBeLessThanOrEqual(frame.base + 1);
      expect(cut.y + cut.height).toBeLessThanOrEqual(frame.base + 1);
      expect(sign.y).toBeGreaterThanOrEqual(frame.head - 4);
      expect(tile.width).toBeGreaterThanOrEqual(44);
      expect(tile.height).toBeGreaterThanOrEqual(frame.wide ? 36 : 40);
      if (!frame.wide) expect(cut.height).toBeGreaterThanOrEqual(58);
    }
  });

  it("gives everybody a board, whatever the size of the table", () => {
    for (const { frame, layout } of layouts)
      for (let count = 1; count <= 15; count++) {
        const area = { x: layout.field.x + 8, y: layout.field.y + 6, width: layout.field.width - 16, height: frame.base - layout.field.y - 16 };
        const boards = boardsIn(area, count, 84 * layout.scale);
        const last = boards.at(count - 1);
        expect(last.y + boards.height).toBeLessThanOrEqual(area.y + area.height + 0.5);
        expect(boards.at(1).x + (count > 6 ? boards.width : 0)).toBeLessThanOrEqual(area.x + area.width + 0.5);
        expect(boards.height).toBeGreaterThanOrEqual(frame.wide && count > 12 ? 34 : 36);
      }
  });

  it("shouts and names the loser without leaving the screen", () => {
    for (const { frame, layout } of layouts)
      for (const name of ["Jo", "Maximilienne", "Jean-Christophe"]) {
        const { shout, sign } = wreckage("Minenexplosion!", name, layout, frame.low);
        expect(textWidth("Minenexplosion!", "numeral", shout.size)).toBeLessThanOrEqual(layout.shout.width);
        expect(sign.x).toBeGreaterThanOrEqual(0);
        expect(sign.x + sign.width).toBeLessThanOrEqual(frame.width);
        expect(sign.y + sign.height).toBeLessThan(frame.base);
      }
  });
});

describe("the table is told after the drawing has shown", () => {
  const seats = Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, noAlcohol: false }));
  const start = (level: "normal" | "extreme" = "normal"): MinefieldState => createMinefield({ players: seats, level, rng: seededRandom(4) });
  const act = (state: MinefieldState, ...actions: Parameters<typeof minefieldReducer>[1][]) => actions.reduce((s, a) => minefieldReducer(s, a, seededRandom(4)), state);
  const safe = (state: MinefieldState) => Array.from({ length: GRID_TILES }, (_, i) => i).filter((i) => !state.grid.mines.includes(i));
  const from = (state: MinefieldState): Step => ({ state, pay: null, lag: 0, dock: 0 });

  it("waits as long for a mine as for a safe tile before anything differs", () => {
    const state = start();
    const good = stepAfter(from(state), act(state, { type: "reveal", index: safe(state)[0]! }), false);
    const bad = stepAfter(from(state), act(state, { type: "reveal", index: state.grid.mines[0]! }), false);
    expect(good).toMatchObject({ lag: TILE.sink, dock: 0, pay: null });
    expect(bad).toMatchObject({ lag: BOOM.hidden, pay: null });
    expect(bad.lag + bad.dock).toBe(BOOM.dock);
    expect(BOOM.hidden).toBeGreaterThan(TILE.sink);
  });

  it("keeps who takes on the table until somebody passes the turn on, even if a player leaves", () => {
    const state = start();
    const [a, b] = safe(state);
    const giving = act(state, { type: "reveal", index: a! }, { type: "reveal", index: b! }, { type: "stop" });
    const given = act(giving, { type: "give", playerId: "p2", all: true });
    const paying = stepAfter(from(giving), given, false);
    expect(paying).toMatchObject({ lag: PAY.wait, dock: PAY.dock, pay: { giverId: "p0" } });
    expect(paying.pay?.lines).toEqual(given.lastPenalties);
    expect(stepAfter(paying, act(given, { type: "addPlayer", player: { id: "p9", name: "P9", noAlcohol: false } }), false).pay).not.toBeNull();
    expect(stepAfter(paying, act(given, { type: "takeBack" }), false).pay).toBeNull();
    expect(afterPay(paying, false).pay).toBeNull();
    expect(stepAfter(paying, act(given, { type: "reveal", index: safe(given).find((i) => !given.grid.revealed[i])! }), false).pay).toBeNull();
  });

  it("says nothing late with Reduce Motion, except the count that has just been given", () => {
    const state = start();
    expect(stepAfter(from(state), act(state, { type: "reveal", index: state.grid.mines[0]! }), true)).toMatchObject({ lag: 0, dock: 0 });
  });

  it("knows the last grid, and never spends long on mines nobody hit", () => {
    const state = start();
    expect(lastGrid(state)).toBe(false);
    expect(lastGrid({ ...state, gridNumber: state.grids! })).toBe(true);
    for (let n = 1; n <= 12; n++) expect(n * mineGap(n)).toBeLessThanOrEqual(400);
  });
});
