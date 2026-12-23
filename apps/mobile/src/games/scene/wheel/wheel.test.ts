import { describe, expect, it } from "vitest";
import { createWheel, seededRandom, wheelReducer } from "@crew/games";
import { sceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { boardText, copiesOf, landing, liftedSlice, pegsOf, sampleAt, sliceName, SPIN, spinTrack, stopAngle, wheelLayout } from "./geometry";

const PHONES = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20]] as const;
const layouts = PHONES.flatMap(([width, height, top, bottom]) => [false, true].map((drunk) => ({ width, frame: sceneFrame({ width, height, top, bottom, drunk }) })));
/** A slice of the drawing under the pointer, when it stands at `angle`. */
const under = (angle: number, slices: number) => Math.floor((((-angle % 360) + 360) % 360) / (360 / slices));

describe("the wheel says what the engine decided", () => {
  it("stops on the right person whatever the number of players, names repeated or not", () => {
    const rng = seededRandom(7);
    for (let players = 2; players <= 16; players++) {
      const slices = players * copiesOf(players);
      expect(slices).toBeGreaterThanOrEqual(4);
      let from = -180 / slices;
      const seats = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, noAlcohol: false }));
      let state = createWheel({ players: seats, level: "normal" });
      for (let i = 0; i < 60; i++) {
        state = wheelReducer(state, { type: "spin" }, rng);
        const spot = landing(state.targetDeg, players);
        const to = stopAngle(spot, from);
        expect(to - from).toBeGreaterThanOrEqual(SPIN.turns * 360);
        expect(to - from).toBeLessThan((SPIN.turns + 1) * 360);
        expect(under(to, slices)).toBe(spot.slot);
        state = wheelReducer(state, { type: "settle" }, rng);
        expect(seats[spot.slot % players]!.id).toBe(state.resultId);
        from = to;
      }
    }
  });

  it("pulls back, then only slows down, and ends exactly where it must", () => {
    const { angles, bends } = spinTrack(-30, 2_000, 60, pegsOf(6));
    expect(angles).toHaveLength(bends.length);
    expect(sampleAt(angles, SPIN.length)).toBe(2_000);
    expect(sampleAt(angles, SPIN.length * 2)).toBe(2_000);
    expect(sampleAt([], 100)).toBe(0);
    expect(Math.min(...angles)).toBeGreaterThan(-40);
    const steps = angles.slice(1).map((a, i) => a - angles[i]!);
    const launched = Math.ceil((SPIN.wind / 1000) * 60) + 1;
    const settling = Math.floor(((SPIN.length - SPIN.rock) / 1000) * 60) - 1;
    for (let i = launched; i < settling; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]! + 0.01);
    expect(Math.max(...bends)).toBeLessThan(28);
    expect(Math.min(...bends)).toBeGreaterThanOrEqual(-9);
  });
});

describe("the drawing of the wheel", () => {
  it("holds in every room, with the paper under it and above the dock", () => {
    for (const { width, frame } of layouts) {
      const w = wheelLayout(frame);
      expect(w.cx - w.rim).toBeGreaterThanOrEqual(5);
      expect(w.cy - w.lifted).toBeGreaterThanOrEqual(frame.head);
      expect(w.board.y + w.board.height).toBeLessThanOrEqual(frame.base);
      expect(w.board.y).toBeGreaterThanOrEqual(w.cy + w.rim);
      expect(w.slip.left + w.slip.width).toBeLessThanOrEqual(width);
      if (!frame.wide) expect(w.rim).toBeGreaterThan(frame.low ? 110 : 150);
    }
  });

  it("writes every name inside its slice and inside the lifted one", () => {
    for (const { width, frame } of layouts) {
      const w = wheelLayout(frame);
      for (const slices of [4, 6, 8, 12, 16])
        for (const name of ["Jo", "Malik", "Élodie", "Maximilienne", "Jean-Christophe"]) {
          const size = 360 / slices;
          const small = sliceName(name, size, slices, w);
          const long = textWidth(name, "numeral", small.size);
          if (small.radial) expect(small.radius - long).toBeGreaterThan(w.hub);
          else expect(long).toBeLessThan(((size * Math.PI) / 180) * small.radius);
          const big = liftedSlice(name, size, w, width);
          expect(big.name.size).toBeGreaterThan(small.size * 0.99);
          expect(big.name.radius + big.name.size * 0.72).toBeLessThan(w.lifted);
          expect(big.shape).not.toContain("NaN");
        }
    }
  });

  it("keeps the sentence on its board", () => {
    for (const { width, frame } of layouts) {
      const w = wheelLayout(frame);
      const text = "La roue a choisi Jean-Christophe.";
      const board = boardText(text, w, width);
      expect(textWidth(text, "title", board.size)).toBeLessThanOrEqual(board.width - 30);
      expect(w.cx - board.width / 2).toBeGreaterThanOrEqual(8);
      expect(board.size).toBeGreaterThan(11);
    }
  });
});
