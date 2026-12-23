import { describe, expect, it } from "vitest";
import { createTruthDare, seededRandom, truthDareReducer, type TruthDareAction, type TruthDareState } from "@crew/games";
import { sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { cardIn, doorsLayout, SMALLEST } from "./layout";
import { comesOut, doorAfter, firstStep, LENGTH, nailed, REFUSE, shutter, swings, unfolds, unnailed, WIDE_OPEN, type DoorStep } from "./steps";

const LONG = "Appelle un pote absent, mets le haut-parleur et annonce-lui très sérieusement que la table a voté : c'est lui ou elle qui organise le prochain week-end. Tout ce qui sera dit pour se défiler pourra être retenu contre lui ou elle.";
const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
  [667, 375, 0, 0],
] as const;

describe("the two doors", () => {
  for (const [width, height, top, bottom] of SIZES)
    for (const drunk of [false, true])
      it(`fit, and the longest card can be read, at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
        const frame = sceneFrame({ width, height, top, bottom, drunk });
        const { door, sign, paper, planks, slip } = doorsLayout(frame);
        expect(door.x[0]).toBeGreaterThanOrEqual(0);
        expect(door.x[1] + door.width).toBeLessThanOrEqual(width);
        expect(door.width).toBeGreaterThan(120);
        expect(door.y).toBeGreaterThanOrEqual(sign.y + sign.height);
        expect(door.y + door.height).toBeLessThanOrEqual(frame.base);
        const { words, top: at } = cardIn(paper, LONG);
        expect(words.size).toBeGreaterThanOrEqual(SMALLEST);
        expect(at + words.height).toBeLessThanOrEqual(paper.height - 4);
        expect(paper.y + paper.height).toBeLessThanOrEqual(frame.base);
        // The word stays over the slip.
        expect(planks.y + planks.height / 2).toBeLessThanOrEqual(height - slip.bottom - 80);
      });
});

describe("what the doors go through", () => {
  const players = ["a", "b", "c"].map((id) => ({ id, name: id }));
  const start = createTruthDare({ players: players as never, level: "normal", content: { truth: { normal: ["t"], hard: [], extreme: [] }, dare: { normal: ["d"], hard: [], extreme: [] } }, rng: seededRandom(1) });
  const go = (step: DoorStep, action: TruthDareAction): DoorStep => {
    const state: TruthDareState = truthDareReducer(step.state, action, seededRandom(2));
    return state === step.state ? step : doorAfter(step, state);
  };
  it("follows the engine, one move at a time", () => {
    let step = firstStep(start);
    step = go(step, { type: "choose", kind: "dare" });
    expect(step).toMatchObject({ move: "opens", side: 1, n: 1 });
    step = go(step, { type: "refuse" });
    expect(step).toMatchObject({ move: "refuses", side: 1, n: 2 });
    step = go(step, { type: "pass" });
    expect(step).toMatchObject({ move: "frees", n: 3 });
    step = go(go(step, { type: "choose", kind: "truth" }), { type: "done" });
    expect(step).toMatchObject({ move: "shuts", side: 0, n: 5 });
    expect(step.before?.current?.kind).toBe("truth");
  });
  it("keeps the picture when somebody else leaves", () => {
    const open = go(firstStep(start), { type: "choose", kind: "truth" });
    expect(go(open, { type: "removePlayer", playerId: "c" })).toMatchObject({ move: "opens", n: 1 });
    // The one who had the card: the doors shut for the next person.
    expect(go(open, { type: "removePlayer", playerId: "a" })).toMatchObject({ move: "shuts", n: 2 });
  });
  it("starts each move where the one before ended", () => {
    const end = (keys: Parameters<typeof bake>[0], move: keyof typeof LENGTH) => poseAt(bake(keys), LENGTH[move]);
    expect(end(swings("opens", true), "opens").r).toBe(WIDE_OPEN);
    for (const move of ["refuses", "shuts"] as const) {
      expect(poseAt(bake(swings(move, true)), 0).r).toBe(WIDE_OPEN);
      expect(end(swings(move, true), move).r).toBe(0);
      expect(end(shutter(move, 400), move).y).toBe(0);
    }
    expect(end(comesOut(80, 10), "opens")).toMatchObject({ x: 0, y: 0, r: 0, sx: 1, sy: 1 });
    for (const i of [0, 1, 2]) {
      expect(poseAt(bake(nailed(i)), REFUSE.slip)).toMatchObject({ x: 0, y: 0, r: 0, sx: 1 });
      expect(end(unnailed(i, 500), "frees").o).toBe(0);
    }
    expect(end(unfolds(130), "shuts").sy).toBe(1);
  });
});
