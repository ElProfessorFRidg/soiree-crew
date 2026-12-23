import { describe, expect, it } from "vitest";
import { sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { handBox, handWords, jabsLayout, namesLayout, pokedBox, rowInside, rowsLayout, SMALLEST, TOUCH } from "./layout";
import { textWidth } from "../metrics";
import { sentence } from "../sentence";
import { beaten, jabs, jabTimes } from "./steps";

const LONG = "Qui a déjà répondu à un message coquin en plein repas de famille, téléphone sous la nappe, en hochant la tête pendant que le cousin parlait de son crédit immobilier ? Oui.";
const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
  [667, 375, 0, 0],
] as const;

for (const [width, height, top, bottom] of SIZES)
  for (const drunk of [false, true])
    describe(`pointing at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
      const frame = sceneFrame({ width, height, top, bottom, drunk });
      const big = (width >= 600 ? frame.scale : 1) || 1;

      it("fits the hand under the header, and the longest question in its palm", () => {
        const box = handBox(frame);
        expect(box.top - box.index * box.k).toBeGreaterThanOrEqual(frame.head);
        expect(box.cuff.y + box.cuff.height / 2).toBeLessThanOrEqual(frame.base);
        const { main, top: at } = handWords(box, LONG);
        expect(main.size).toBeGreaterThanOrEqual(SMALLEST);
        expect(at + main.height).toBeLessThanOrEqual(box.words.height + 14);
      });

      it("keeps a finger's height for every name, up to sixteen", () => {
        for (const count of [3, 6, 7, 8, 12, 16]) {
          const rows = rowsLayout(frame, ["Maximilienne", ...Array.from({ length: count - 1 }, (_, i) => `Jo${i}`)], LONG);
          expect(rows.height).toBeGreaterThanOrEqual(TOUCH);
          expect(rows.width).toBeGreaterThan(90);
          const last = rows.cells.at(-1)!;
          expect(last.y + rows.height).toBeLessThanOrEqual(frame.base);
          expect(rows.cells[0]!.y).toBeGreaterThanOrEqual(rows.question.y + rows.question.words.height);
          for (const n of [1, 3, count]) {
            const { reach, size } = rowInside(rows, "Maximilienne", n, true);
            expect(size).toBeGreaterThan(9);
            // No hand covers the name nor its count.
            for (const one of reach) expect(one).toBeLessThan(rows.width);
          }
          const names = namesLayout(frame, count, drunk);
          expect(names.height).toBeGreaterThanOrEqual(TOUCH);
          expect(names.top).toBeGreaterThanOrEqual(frame.head);
          expect(names.cells.at(-1)!.y + names.height).toBeLessThanOrEqual(frame.base);
          if (frame.wide) continue;
          const fist = handBox(frame, { fist: true, low: names.top - 14 });
          const { top: from, main, sub } = handWords(fist, "Geheime Karte", "Нажми, чтобы прочитать, никому не показывая");
          expect(from + main.height + 8 + (sub?.height ?? 0)).toBeLessThanOrEqual(fist.words.height + 10);
          expect(fist.top).toBeGreaterThanOrEqual(frame.head);
        }
      });

      it("shows whoever was pointed at between the header and the slip", () => {
        for (const winners of [1, 2, 3, 5, 9])
          for (const payers of [1, 3, 6]) {
            const jab = jabsLayout(frame, winners, 4, Math.max(winners, payers), drunk);
            const floor = frame.wide ? frame.base : frame.height - jab.slip.bottom - jab.slip.maxHeight;
            for (const { x, y, width: w, height: h } of jab.targets) {
              expect(h).toBeGreaterThan(26);
              expect(y - h / 2).toBeGreaterThanOrEqual(frame.head);
              expect(y + h / 2).toBeLessThanOrEqual(floor);
              expect(x - w / 2).toBeGreaterThanOrEqual(0);
              expect(x + w / 2).toBeLessThanOrEqual(width);
            }
          }
      });

      it("keeps the poked name on the screen", () => {
        const over = Math.min(92 * Math.max(1, big), frame.room * 0.2);
        const box = handBox(frame, { over });
        expect(handWords(box, "Maximilienne, tu paies pour entendre la question ?").main.height).toBeLessThanOrEqual(box.words.height);
        const { x, y, width: w, height: h } = pokedBox(frame, box, over);
        expect(y - h / 2).toBeGreaterThanOrEqual(frame.head - 1);
        expect(x - w / 2).toBeGreaterThanOrEqual(0);
        expect(x + w / 2).toBeLessThanOrEqual(width);
      });
    });

describe("the hands that come back", () => {
  it("lands them all in one breath, whatever their number", () => {
    for (const count of [0, 1, 2, 5, 16]) {
      const times = jabTimes(count);
      expect(times.starts).toHaveLength(count);
      expect(times.last).toBeLessThanOrEqual(640);
      expect(times.slip).toBeGreaterThan(times.last);
      expect(times.lock).toBeGreaterThanOrEqual(times.dock);
      const turns = Array.from({ length: count }, (_, i) => i * 40);
      const board = beaten(times, turns, null);
      expect(board.every((key, i) => i === 0 || key.at >= board[i - 1]!.at)).toBe(true);
      expect(poseAt(bake(board), times.length)).toMatchObject({ x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 });
      for (const at of times.starts) expect(poseAt(bake(jabs(at, 500)), times.length).x).toBe(0);
    }
  });
});

describe("a sentence", () => {
  it("does not leave its last word alone", () => {
    const { lines } = sentence("Qui, à un mariage, finirait au micro à raconter une anecdote gênante sur les mariés pendant que le DJ essaie de reprendre la main ?", "title", 260, 170, 26, 17);
    const widths = lines.map((line) => textWidth(line, "title", 20));
    expect(widths.at(-1)!).toBeGreaterThan(Math.max(...widths) * 0.4);
  });
});
