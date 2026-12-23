import { describe, expect, it } from "vitest";
import { band, BENT_MATRIX, BENT_MOUTH, cracks, crackStep, FRACTURES, fractureOf, heatScale, MOUTH, R } from "./bomb/geometry";
import { bombLayout, ropeTip, type SceneInput } from "./bomb/layout";
import { bowlAt, burnPose, burnt, dangerStep, neckAt, nextRoll, pieceAt, PIECE_FLIGHTS, rollIn, rollOut, settlePose, slipLanding, TIMES } from "./bomb/motion";
import { fitSize, textWidth, wrapText } from "./metrics";
import { shelves } from "./shelf";
import { sweep } from "./shapes";

const screen = (over: Partial<SceneInput> = {}): SceneInput => ({
  width: 390,
  height: 844,
  top: 59,
  bottom: 34,
  drunk: false,
  freePass: false,
  players: 6,
  prompt: "Une chanson qu’on entend à tous les mariages",
  rule: "Un mot chacun, sans répéter",
  ...over,
});
const PHONES = [[390, 844, 59, 34], [375, 667, 20, 0], [430, 932, 59, 34], [360, 640, 24, 0], [844, 390, 0, 21], [820, 1180, 24, 20]] as const;

describe("text measured before it is painted", () => {
  it("knows the fonts of the app, accents included, and stays careful with the letters they lack", () => {
    expect(Math.abs(textWidth("Maximilienne", "numeral", 100) - 488.7)).toBeLessThan(1);
    expect(textWidth("é", "title", 100)).toBeCloseTo(textWidth("e", "title", 100), 1);
    expect(textWidth("Ж", "numeral", 100)).toBeGreaterThan(textWidth("M", "numeral", 100));
    expect(fitSize("Jo", "numeral", 132, 278)).toBe(132);
  });

  it("balances lines without adding one, and never drops a word", () => {
    const text = "Un truc qui traîne au fond d’un sac";
    const lines = wrapText(text, "title", 27, 200);
    expect(lines.join(" ")).toBe(text);
    expect(lines.every((line) => textWidth(line, "title", 27) <= 200)).toBe(true);
  });
});

describe("the drawing of the bomb", () => {
  it("writes twelve letters at 56 px or more on a 390 px phone, and does not blow up two", () => {
    const { k } = bombLayout(screen());
    expect(band("Maximilienne").fontSize * k).toBeGreaterThanOrEqual(56);
    expect(band("Jo").fontSize).toBe(132);
  });

  it("breaks along its own cracks, which only grow and never open early", () => {
    for (const cut of FRACTURES) {
      expect(cut.pieces).toHaveLength(6);
      expect(crackStep(0.5, cut)).toBe(-1);
      expect(cracks(cut, -1, 1)).toBe("");
      expect(crackStep(1, cut)).toBe(cut.growth.length);
      const all = cracks(cut, cut.growth.length, 1);
      expect(all.match(/M/g)).toHaveLength(5);
      expect(all).not.toContain("NaN");
      for (const piece of cut.pieces) expect(sweep(piece, [0, 12])).not.toContain("NaN");
    }
    expect(fractureOf(5)).toBe(FRACTURES[0]);
  });

  it("puts the burnt rope at the mouth of the bent collar, by the matrix as by the formula", () => {
    const [a, b, c, d, e, f] = BENT_MATRIX;
    expect(a * MOUTH[0] + c * MOUTH[1] + e).toBeCloseTo(BENT_MOUTH[0], 3);
    expect(b * MOUTH[0] + d * MOUTH[1] + f).toBeCloseTo(BENT_MOUTH[1], 3);
  });

  it("heats up from the collar without ever going back", () => {
    for (const shape of [0, 1, 2] as const) for (let t = 0.05; t <= 1; t += 0.05) expect(heatScale(t, shape)).toBeGreaterThanOrEqual(heatScale(t - 0.05, shape));
    expect(heatScale(0, 0)).toBe(0);
  });
});

describe("the scene on every screen", () => {
  it.each(PHONES)("holds at %i by %i, with 2 to 16 people, in every mode", (width, height, top, bottom) => {
    for (const players of [2, 3, 4, 6, 8, 12, 16])
      for (const mode of [{}, { freePass: true }, { drunk: true }]) {
        const g = bombLayout(screen({ width, height, top, bottom, players, ...mode }));
        expect(g.cx - g.radius).toBeGreaterThanOrEqual(0);
        expect(g.cx + g.radius).toBeLessThanOrEqual(width);
        expect(g.cy + g.radius).toBeLessThanOrEqual(g.base);
        expect(g.tag.x + g.tag.width).toBeLessThan(width);
        expect(g.tag.y).toBeGreaterThanOrEqual(g.head);
        expect(g.tag.y + g.tag.height).toBeLessThan(g.base);
        // The card may tuck behind the shell, never behind the band with the name.
        if (!g.wide) expect(g.tag.y + g.tag.height).toBeLessThan(g.cy + 0.02 * g.radius);
        expect(g.grid.columns * Math.ceil(players / g.grid.columns)).toBeGreaterThanOrEqual(players);
        expect(g.rope.path).not.toContain("NaN");
      }
  });

  it("keeps the words of the card readable, however long the prompt", () => {
    for (const prompt of ["Un pays", "Un pays qui commence par la dernière lettre du mot d’avant", "Eine Berühmtheit, die man nur unter ihrem Künstlernamen kennt, und zwar nachgemacht"]) {
      const g = bombLayout(screen({ width: 375, height: 667, top: 20, bottom: 0, prompt }));
      expect(g.tag.size).toBeGreaterThanOrEqual(19);
      expect(g.tag.lines.join(" ")).toBe(prompt);
    }
  });

  it("walks the spark from the free end of the rope to the collar", () => {
    const g = bombLayout(screen());
    const end = ropeTip(g.rope.points, g.rope.length);
    expect(end.x).toBeLessThan(60);
    expect(ropeTip(g.rope.points, 0).x).toBeCloseTo(g.mouth[0], 0);
    expect(burnt(0, false, -1)).toBe(0);
    expect(burnt(0.5, true, -1)).toBeLessThan(burnt(0.9, true, -1));
    expect(burnt(0.5, true, TIMES.hold)).toBe(1);
  });
});

describe("the movements", () => {
  const clock = { calm: false, reduce: false, width: 390, radius: 160, cx: 195 };

  it("end still: a movement that is over leaves nothing behind", () => {
    const rest = { sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, tag: 0, cord: 0 };
    for (const [key, value] of Object.entries(settlePose(TIMES.settle))) expect(value).toBeCloseTo(rest[key as keyof typeof rest], 5);
    expect(rollIn(TIMES.pass, clock).x).toBeCloseTo(0, 5);
    expect(rollIn(TIMES.pass, clock).rot).toBeCloseTo(0, 5);
    expect(nextRoll(TIMES.roll, clock).x).toBeCloseTo(0, 5);
    expect(slipLanding(TIMES.boom)).toMatchObject({ rot: 0, scale: 1, opacity: 1 });
    expect(Math.abs(slipLanding(TIMES.boom).y)).toBe(0);
    expect(bowlAt(TIMES.boom, 80, -90, 600).x).toBe(0);
    expect(neckAt(TIMES.boom, 80, -90, 600)).toMatchObject({ x: 0, scale: 1, opacity: 1 });
  });

  it("shows one bomb at a time at each end of a pass", () => {
    expect(rollOut(0, clock).opacity).toBe(1);
    expect(rollIn(0, clock).opacity).toBe(0);
    expect(rollOut(TIMES.rest, clock).opacity).toBe(0);
    expect(rollIn(TIMES.rest, clock).opacity).toBe(1);
  });

  it("does not shake, roll or pulse in drunk mode and Reduce Motion", () => {
    const pose = burnPose({ ...clock, calm: true, k: 1, low: false, danger: 0.95, burning: true, tick: 40, lean: 1, step: 80, now: 1234, arm: 200 });
    expect(pose).toEqual({ sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, tag: 0, cord: 0 });
    for (let t = 0; t <= TIMES.pass; t += 10) expect(rollIn(t, { ...clock, calm: true }).x + rollOut(t, { ...clock, calm: true }).x).toBe(0);
  });

  it("sends every piece off the screen before the words are read", () => {
    for (const flight of PIECE_FLIGHTS) expect(pieceAt(450, flight, 390, 640).opacity).toBe(0);
    expect([0, 0.33, 0.66, 0.85].map(dangerStep)).toEqual([0, 1, 2, 3]);
  });
});

const BOMB = { wide: 2.14, tall: 2.32 };
const SLICE = { wide: 1.34, tall: 1.06 };

describe("the end shelf", () => {
  const rooms = [
    { width: 390, height: 480 },
    { width: 375, height: 330 },
    { width: 820, height: 860 },
  ];
  it("gives everyone one bomb, inside the room, never one over another", () => {
    for (const spec of [BOMB, SLICE])
      for (const { width, height } of rooms)
      for (let n = 2; n <= 16; n++) {
        const counts = Array.from({ length: n }, (_, i) => (i * 7) % 11).sort((a, b) => b - a);
        const rows = shelves(counts, width, 100, height, spec);
        expect(rows.flatMap((row) => row.items.map((item) => item.index)).sort((a, b) => a - b)).toEqual(counts.map((_, i) => i));
        for (const row of rows) {
          expect(row.y).toBeLessThanOrEqual(100 + height);
          for (const [i, item] of row.items.entries()) {
            expect(item.x - (item.unit * spec.wide) / 2.14).toBeGreaterThanOrEqual(0);
            expect(item.x + (item.unit * spec.wide) / 2.14).toBeLessThanOrEqual(width);
            expect(row.y - item.unit * spec.tall).toBeGreaterThanOrEqual(99);
            const before = row.items[i - 1];
            if (before) expect(item.x - (item.unit * spec.wide) / 2.14).toBeGreaterThanOrEqual(before.x + (before.unit * spec.wide) / 2.14);
          }
        }
      }
  });
  it("draws more penalties bigger, and the same count the same", () => {
    const sizes = shelves([6, 3, 3, 0], 390, 100, 480, BOMB).flatMap((row) => row.items).sort((a, b) => a.index - b.index).map((item) => item.unit);
    expect(sizes[0]).toBeGreaterThan(sizes[1]!);
    expect(sizes[1]).toBe(sizes[2]);
    expect(sizes[2]).toBeGreaterThan(sizes[3]!);
  });
});
