import { describe, expect, it } from "vitest";
import { sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { leanOf, pileFor, pileHeight, questionIn, SMALLEST, verdictLayout, weightAt } from "./layout";
import { BLOW, givesUp, HIT, jumps, raised, strikes, THROW, thrown, tips } from "./steps";

const LONG = "pourrait tenir une double vie pendant dix ans, avec deux appartements, deux prénoms et une seule excuse pour les week-ends, sans que personne ici ne remarque rien ?";
const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
  [667, 375, 0, 0],
] as const;

describe("the scales", () => {
  for (const [width, height, top, bottom] of SIZES)
    for (const drunk of [false, true])
      it(`has room for the question, the pans, the word and the paper at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
        const frame = sceneFrame({ width, height, top, bottom, drunk });
        const layout = verdictLayout(frame, LONG, 14, drunk);
        const { question, pivot, arm, board, chain, foot, k, after } = layout;
        const { words, lead, top: air } = questionIn(question, "Qui des deux…", LONG);
        expect(words.size).toBeGreaterThanOrEqual(SMALLEST);
        expect(air + lead * 1.3 + words.height).toBeLessThanOrEqual(question.height + 1);
        if (!frame.wide) expect(question.y + question.height).toBeLessThanOrEqual(pivot.y - 20 * k);
        expect(pivot.x - arm - board.width / 2).toBeGreaterThanOrEqual(0);
        expect(pivot.x + arm + board.width / 2).toBeLessThanOrEqual(width);
        // The two boards do not touch while they are level.
        expect(2 * arm).toBeGreaterThan(board.width);
        expect(chain).toBeGreaterThan(60);
        expect(foot.top + foot.height).toBeCloseTo(frame.base);
        expect(pileHeight(layout.iron, 14)).toBeLessThanOrEqual(chain);
        for (const { shout, size } of [after.alone, after.two, after.none]) {
          expect(shout.height, "room to shout").toBeGreaterThanOrEqual(40);
          expect(size).toBeGreaterThanOrEqual(0.78);
        }
        for (const { x, y } of layout.minus) {
          expect(x).toBeGreaterThanOrEqual(22);
          expect(x).toBeLessThanOrEqual(width - 22);
          expect(y).toBeLessThanOrEqual(frame.base - 20);
        }
      });
});

describe("the weights", () => {
  it("pile up from the floor, without two at the same place, whatever their number", () => {
    for (let most = 1; most <= 14; most++) {
      const pile = pileFor(most, 150, 140, 30);
      for (let count = 1; count <= most; count++) {
        const seen = Array.from({ length: count }, (_, i) => weightAt(pile, i, count));
        expect(new Set(seen.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)).size).toBe(count);
        for (const { x, y } of seen) {
          expect(Math.abs(x) + pile.size / 2).toBeLessThanOrEqual(80);
          expect(y).toBeLessThanOrEqual(0);
        }
      }
    }
  });
  it("lean towards whoever has the most, never upside down", () => {
    expect(leanOf([2, 2])).toBe(0);
    expect(leanOf([0, 1])).toBeGreaterThan(4);
    expect(leanOf([3, 0])).toBeLessThan(leanOf([1, 0]));
    expect(Math.abs(leanOf([14, 0]))).toBeLessThan(15);
  });
});

describe("the blow", () => {
  it("starts and ends where the scales are drawn", () => {
    expect(poseAt(bake(strikes(1, 1)), HIT).r).toBeCloseTo(0);
    expect(poseAt(bake(strikes(-1, 1)), BLOW.length)).toMatchObject({ x: 0, y: 0, r: 0 });
    expect(poseAt(bake(givesUp(1)), BLOW.length).o).toBe(0);
    expect(poseAt(bake(tips(12)), 0).r).toBe(0);
    expect(poseAt(bake(tips(12)), BLOW.length).r).toBe(12);
    expect(poseAt(bake(raised(40, 0.9)), BLOW.length)).toMatchObject({ y: -40, sx: 0.9 });
    for (const i of [0, 3, 9]) expect(poseAt(bake(jumps(i, 1, 1)), BLOW.length + 60)).toMatchObject({ x: 0, y: 0 });
    expect(poseAt(bake(thrown(80, 200, 1, 1)), THROW)).toMatchObject({ x: 0, y: 0, sx: 1, sy: 1 });
  });
});
