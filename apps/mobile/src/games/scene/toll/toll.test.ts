import { describe, expect, it } from "vitest";
import { CHECKPOINTS, createTollRoad, seededRandom, tollRoadReducer, type TollGuess, type TollRoadState } from "@crew/games";
import { sceneFrame } from "../frame";
import { textWidth } from "../metrics";
import { askLines, CAR, tollLayout } from "./layout";
import { AWAY, driverAfter, lampsOf, SMASH, tollAfter, verdictOf, type TollStep } from "./steps";

const SCREENS = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [667, 375, 0, 0], [820, 1180, 24, 20], [1180, 820, 24, 20]] as const;
const cases = SCREENS.flatMap(([width, height, top, bottom]) => [false, true].map((drunk) => ({ drunk, frame: sceneFrame({ width, height, top, bottom, drunk }) }))).map((c) => ({ ...c, layout: tollLayout(c.frame) }));

describe("the road fits every screen", () => {
  it("keeps both cards whole, side by side, under the gantry and off the edges", () => {
    for (const { frame, layout } of cases) {
      const { sign, beam } = layout;
      expect(sign.y).toBeGreaterThan(beam.y + beam.height);
      expect(sign.known).toBeGreaterThanOrEqual(12);
      expect(sign.known + sign.width).toBeLessThan(sign.next);
      expect(sign.next + sign.width).toBeLessThanOrEqual(frame.width - 12);
      expect(sign.height).toBeGreaterThanOrEqual(90);
    }
  });

  it("stands the car between the words and the buttons, inside the screen", () => {
    for (const { frame, layout } of cases) {
      const { k, far, ground, words, lifted } = layout;
      expect(ground).toBeLessThan(frame.base);
      expect(far.x - CAR.half * k).toBeGreaterThanOrEqual(layout.board);
      expect(far.x + CAR.half * k).toBeLessThanOrEqual(frame.width);
      if (!frame.wide) expect(ground - CAR.tall * k).toBeGreaterThanOrEqual(words.y + words.height - 4);
      // Hit, its name is over the paper and its roof under the words.
      if (!frame.wide) expect(ground - lifted - 104 * k).toBeGreaterThan(words.y);
      expect(k).toBeGreaterThan(0.6);
    }
  });

  it("never lets the burst reach the words", () => {
    for (const { frame, layout } of cases) if (!frame.wide && layout.burst.tall > 0.34) expect(layout.burst.y - 138 * 1.2 * layout.burst.tall * layout.k).toBeGreaterThan(layout.words.y + layout.words.height * 0.5);
  });

  it("asks on two lines at most, inside the box, in every language", () => {
    const asked = ["Plus haute ou plus basse ?", "Higher or lower?", "Zoll: Rot oder Schwarz?", "Таможня: красное или чёрное?", "¿Más alta o más baja?", "Alfândega: vermelho ou preto?"];
    for (const { layout } of cases)
      for (const text of asked) {
        const { lines, size, pitch } = askLines(text, layout.words);
        expect(lines.length).toBeLessThanOrEqual(2);
        expect(size).toBeGreaterThanOrEqual(14);
        expect(lines.length * pitch).toBeLessThanOrEqual(layout.words.height + 1);
        for (const line of lines) expect(textWidth(line, "title", size)).toBeLessThanOrEqual(layout.words.width + 0.5);
      }
  });
});

describe("the drawing follows the engine", () => {
  let rng = seededRandom(1);
  const start = (seed: number, count = 3): TollStep => {
    rng = seededRandom(seed);
    const state = createTollRoad({ players: ["Jade", "Malik", "Zoé", "Théo"].slice(0, count).map((name) => ({ id: name, name, noAlcohol: false, wasted: false })), level: "normal", rng });
    return { state, leg: 0, came: "start", before: null, lag: 0, dock: 0 };
  };
  const reduce = (step: TollStep, action: Parameters<typeof tollRoadReducer>[1]) => tollAfter(step, tollRoadReducer(step.state, action, rng), false);
  const guessFor = (s: TollRoadState): TollGuess => (s.checkpoint === 1 ? "red" : s.current.rank >= 8 ? "lower" : "higher");

  it("starts a new leg at every gate and says how the car got there", () => {
    for (let seed = 1; seed <= 60; seed++) {
      let step = start(seed);
      for (let i = 0; i < 400 && step.state.phase !== "end"; i++) {
        const was = step;
        step = reduce(step, { type: "guess", guess: guessFor(step.state) });
        const result = step.state.lastResult!;
        const verdict = verdictOf(result);
        expect(step.leg).toBe(was.leg);
        expect(step.lag + step.dock).toBe(verdict === "hit" ? step.lag : SMASH.dock);
        // Whoever is announced on the button is who drives next.
        const next = result.arrived ? driverAfter(step.state) : null;
        const lamps = lampsOf(step.state, CHECKPOINTS);
        expect(lamps).toHaveLength(CHECKPOINTS);
        if (verdict === "road") expect(lamps.every((l) => l === "done")).toBe(true);
        if (verdict === "miss") expect(lamps.filter((l) => l === "bad")).toHaveLength(1);
        const paid = step;
        step = reduce(step, { type: "next" });
        if (step.state.phase === "end") {
          expect(next).toBeNull();
          break;
        }
        expect(step.leg).toBe(paid.leg + 1);
        expect(step.before).toBe(result);
        expect(step.came).toBe(result.arrived ? "driver" : result.hit ? "next" : "back");
        if (next) expect(step.state.order.players[step.state.order.turn]!.id).toBe(next.id);
        // The card that was drawn is the one on the table now.
        expect(step.state.current).toEqual(result.drawn);
      }
      expect(step.state.phase).toBe("end");
    }
  });

  it("brings another car when whoever drives leaves the table", () => {
    const step = reduce(start(4, 4), { type: "removePlayer", playerId: "Jade" });
    expect(step.came).toBe("driver");
    expect(step.leg).toBe(1);
    expect(step.before).toBeNull();
    expect(reduce(start(4, 4), { type: "removePlayer", playerId: "Zoé" }).leg).toBe(0);
  });

  it("gives the buttons back only once the paper can be read", () => {
    expect(SMASH.lock).toBeGreaterThanOrEqual(900);
    expect(AWAY.lock).toBeGreaterThan(AWAY.slip);
    expect(SMASH.hit).toBeLessThan(SMASH.word);
  });
});
