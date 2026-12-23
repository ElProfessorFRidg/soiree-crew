import { describe, expect, it } from "vitest";
import { sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { digLayout, gardenLayout, HELMET, lensOf, lookLayout as helmetLayout, signName, talkLayout, tangents } from "../moles/layout";
import { DIG, popsOut } from "../moles/steps";
import { dialLayout, lookLayout as safeLayout, resultLayout, wallLayout } from "../safe/layout";
import { CAUGHT, forward, MISSED, wallFalls } from "../safe/steps";

const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
  [667, 375, 0, 0],
] as const;
const crowd = (count: number) => ["Maximilienne", ...Array.from({ length: count - 1 }, (_, i) => `Jo${i}`)];
/** What a finger needs. */
const TOUCH = 44;

for (const [width, height, top, bottom] of SIZES)
  for (const drunk of [false, true])
    describe(`secrets at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
      const frame = sceneFrame({ width, height, top, bottom, drunk });

      it("fits a whole safe between the sentence and the dock", () => {
        const { title, safe, size, floor } = safeLayout(frame);
        expect(title.y).toBeGreaterThanOrEqual(frame.head);
        if (!frame.wide) expect(safe.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
        expect(floor).toBeLessThanOrEqual(frame.base);
        expect(size.card.width).toBeLessThanOrEqual(size.hole.width);
        expect(size.card.height).toBeGreaterThan(70);
        expect(size.door.width * size.door.height).toBeGreaterThan(TOUCH * TOUCH * 4);
      });

      it("keeps the light of a helmet above the lamp, and the word inside the light", () => {
        const { disc, helmet, words, mound } = helmetLayout(frame);
        expect(disc.y - disc.ry).toBeGreaterThanOrEqual(frame.head - 1);
        expect(disc.x - disc.rx).toBeGreaterThanOrEqual(0);
        expect(mound).toBeLessThan(frame.base);
        for (const [x, y] of [
          [words.x, words.y],
          [words.x + words.width, words.y + words.height],
        ] as const)
          expect(((x - disc.x) / disc.rx) ** 2 + ((y - disc.y) / disc.ry) ** 2).toBeLessThanOrEqual(1.05);
        const lens = lensOf(helmet);
        if (!frame.wide) expect(lens.y - HELMET.lamp * helmet.k).toBeGreaterThan(disc.y + disc.ry * 0.6);
        // The beam touches the disc: it never cuts it.
        for (const [x, y] of tangents(disc, lens)) expect(((x - disc.x) / disc.rx) ** 2 + ((y - disc.y) / disc.ry) ** 2).toBeCloseTo(1, 3);
      });

      it("shows the time in both worlds without covering the sentence", () => {
        const dial = dialLayout(frame);
        expect(dial.y - dial.r).toBeGreaterThanOrEqual(frame.head);
        expect(dial.y + dial.r).toBeLessThanOrEqual(frame.base);
        expect(dial.words.y + dial.words.height).toBeLessThanOrEqual(frame.base);
        for (const timed of [true, false]) {
          const { words, carrot, soil, sink } = talkLayout(frame, timed);
          if (!frame.wide) expect(carrot.top - carrot.width * 0.68).toBeGreaterThanOrEqual(words.y + words.height - 1);
          // Once it has been pulled all the way, not a leaf stands out.
          expect(carrot.top + sink - carrot.width * 0.68).toBeGreaterThanOrEqual(soil);
        }
      });

      it("gives everybody a box and a molehill large enough for a finger", () => {
        for (const count of [3, 4, 6, 7, 10, 16]) {
          const names = crowd(count);
          for (const cells of [wallLayout(frame, names).cells, gardenLayout(frame, names).cells]) {
            expect(cells).toHaveLength(count);
            for (const cell of cells) {
              expect(cell.height).toBeGreaterThanOrEqual(TOUCH);
              expect(cell.width).toBeGreaterThanOrEqual(TOUCH * 1.5);
              expect(cell.x).toBeGreaterThanOrEqual(0);
              expect(cell.x + cell.width).toBeLessThanOrEqual(width);
              expect(cell.y).toBeGreaterThanOrEqual(frame.head - 1);
              expect(cell.y + cell.height).toBeLessThanOrEqual(frame.base + 1);
            }
          }
          const garden = gardenLayout(frame, names);
          expect(signName("Maximilienne", garden.cells[0]!, garden.sign)).toBeGreaterThan(9);
        }
      });

      it("leaves the verdict, the drawing and the slip each their place", () => {
        for (const paper of frame.wide ? [0] : [0, 90, frame.room * 0.5]) {
          const { title, safe, card } = resultLayout(frame, paper);
          expect(safe.y).toBeGreaterThanOrEqual(title.y + title.height);
          expect(safe.height).toBeGreaterThan(80);
          expect(card.x + card.width).toBeLessThanOrEqual(width);
          for (const two of [false, true]) {
            const { disc, helmets, mound, note, boot } = digLayout(frame, paper, two);
            expect(disc.y - disc.ry).toBeGreaterThanOrEqual(frame.head);
            expect(helmets).toHaveLength(two ? 2 : 1);
            for (const helmet of helmets) {
              expect(helmet.k).toBeGreaterThan(0.15);
              expect(lensOf(helmet).y).toBeGreaterThan(disc.y + disc.ry * 0.5);
            }
            if (note) expect(mound).toBeLessThan(note.y);
            if (note && paper > 0) expect(note.y + note.height).toBeLessThanOrEqual(frame.base - 12 - paper);
            if (!two) expect(boot.y - 188 * boot.k).toBeGreaterThan(frame.head + 40);
          }
        }
      });
    });

describe("the accusation", () => {
  it("opens the dock after everything has landed, and the lock outlives it", () => {
    for (const blow of [CAUGHT, MISSED, DIG]) {
      expect(blow.title).toBeLessThan(blow.slip);
      expect(blow.slip).toBeLessThan(blow.dock);
      expect(blow.dock).toBeLessThan(blow.lock);
      expect(blow.lock).toBeLessThanOrEqual(blow.length);
      expect(blow.lock).toBeGreaterThanOrEqual(700);
    }
  });

  it("ends with everything at rest, where the drawing puts it", () => {
    const from = { x: -90, y: 120, sx: 0.4, sy: 0.3 };
    for (const blow of [CAUGHT, MISSED]) {
      const end = poseAt(bake(forward(blow, from)), blow.length);
      expect([end.x, end.y, end.sx, end.sy].map((v) => Math.round(v * 100) / 100)).toEqual([0, 0, 1, 1]);
      expect(poseAt(bake(wallFalls(blow.comes, 700)), blow.length).y).toBeGreaterThanOrEqual(700);
    }
    const mole = poseAt(bake(popsOut(DIG.out + 40, 300)), DIG.length);
    expect([mole.y, mole.r, mole.o]).toEqual([0, 0, 1]);
  });
});
