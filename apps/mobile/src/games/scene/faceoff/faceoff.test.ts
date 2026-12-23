import { describe, expect, it } from "vitest";
import { createFaceOff, faceOffReducer, seededRandom, type FaceOffAction, type GameLevel } from "@crew/games";
import { sceneFrame } from "../frame";
import { faceLayout, fallen, FIST, held, WRECK, WRIST } from "./layout";
import { beaten, BLOW, faceAfter, HIT, type FaceStep } from "./steps";

const SCREENS = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20], [1180, 820, 24, 20]] as const;
const cases = SCREENS.flatMap(([width, height, top, bottom]) => [false, true].map((drunk) => sceneFrame({ width, height, top, bottom, drunk }))).map((frame) => ({ frame, layout: faceLayout(frame) }));

describe("two fists fit every screen", () => {
  it("gives each player the same half, between the header and the buttons", () => {
    for (const { frame, layout } of cases) {
      const { sides, deep, span, across } = layout;
      for (const { cx, cy } of sides) {
        const [halfWide, halfHigh] = across ? [deep / 2, span / 2] : [span / 2, deep / 2];
        expect(cy - halfHigh).toBeGreaterThanOrEqual(frame.head);
        expect(cy + halfHigh).toBeLessThanOrEqual(frame.base + 0.5);
        expect(cx - halfWide).toBeGreaterThanOrEqual(-0.5);
        expect(cx + halfWide).toBeLessThanOrEqual(frame.width + 0.5);
      }
      // Turned towards two people who face each other.
      expect(Math.abs(sides[0].turn - sides[1].turn)).toBe(180);
    }
  });

  it("keeps a fist and its cards in its own half, whatever it holds", () => {
    for (const { layout } of cases)
      for (const n of [1, 2, 3])
        for (const { width, turn } of held(n)) {
          const a = (Math.abs(turn) * Math.PI) / 180;
          const top = FIST.tall - 2 + WRIST;
          expect((Math.sin(a) * top + (Math.cos(a) * width) / 2) * layout.k).toBeLessThanOrEqual(layout.span / 2);
          expect((-WRIST + Math.cos(a) * top + (Math.sin(a) * width) / 2) * layout.k + layout.foot).toBeLessThanOrEqual(layout.deep);
        }
  });

  it("stacks paper, wreck and cards without one over the other", () => {
    for (const { frame, layout } of cases) {
      const { deep, wreck, row, k, push, slip } = layout;
      expect(row.top).toBeGreaterThanOrEqual(push);
      expect(row.top + row.height).toBeLessThanOrEqual(deep - wreck - WRECK.tall * k + 0.5);
      expect(row.height).toBeGreaterThanOrEqual(frame.low ? 28 : 60);
      expect(slip.width).toBeLessThanOrEqual(layout.span);
      for (const n of [1, 2, 3]) {
        const { cards, words } = fallen(layout, n);
        expect(cards).toHaveLength(n);
        expect(cards[0]!.x - cards[0]!.width / 2).toBeGreaterThanOrEqual(8);
        expect(words.x + words.width).toBeLessThanOrEqual(layout.span - 8);
        expect(words.width).toBeGreaterThanOrEqual(60);
      }
    }
  });
});

describe("the duel follows the engine", () => {
  const players = [{ id: "a", name: "Jade", noAlcohol: false }, { id: "b", name: "Malik", noAlcohol: false }];
  it("one leg per round, the old hands kept until they have left", () => {
    for (const level of ["normal", "hard", "extreme"] as const satisfies readonly GameLevel[]) {
      const rng = seededRandom(7);
      let step: FaceStep = { state: createFaceOff({ players, level, rng }), leg: 0, before: null, lag: 0, dock: 0 };
      const act = (action: FaceOffAction) => (step = faceAfter(step, faceOffReducer(step.state, action, rng), false));
      for (let round = 0; step.state.phase !== "end"; round++) {
        expect(step.leg).toBe(round);
        const hands = step.state.hands;
        act({ type: "reveal" });
        expect(step.leg).toBe(round);
        expect(step.lag).toBe(HIT);
        expect(step.lag + step.dock).toBe(BLOW.dock);
        const result = step.state.result!;
        const down = beaten(result, "a");
        // Whoever goes down on the picture is who pays on the paper.
        expect(result.penalties.map((l) => l.playerId)).toEqual(players.filter((_, i) => down[i]).map((p) => p.id));
        act({ type: "next" });
        if (step.state.phase === "hidden") expect(step.before).toEqual({ hands, result });
      }
      expect(step.state.endReason).toBe("completed");
    }
  });

  it("keeps the buttons still until the paper is there", () => {
    expect(BLOW.lock).toBeGreaterThanOrEqual(900);
    expect(BLOW.slip).toBeGreaterThan(BLOW.word);
    expect(beaten(null, "a")).toEqual([false, false]);
  });
});
