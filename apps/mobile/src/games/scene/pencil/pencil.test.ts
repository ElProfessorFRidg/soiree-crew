import { describe, expect, it } from "vitest";
import { DOCK_WIDTH, sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { brokenLayout, drawLayout, foundLayout, nameEnd, PAD, readyLayout, tip, toolWidth } from "./layout";
import { ARRIVE, BREAK, BROKEN, FOUND, GO, halfStays, inkGoes, padComes, padFalls, padGrows, pencilComes, pencilRises, PINNED, pointFlies, sheetSlides, SPLINTERS, splinterFlies, swells, tears } from "./steps";

const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [1180, 820, 24, 20],
  [844, 390, 0, 21],
  [667, 375, 0, 0],
] as const;
/** What a finger needs. */
const TOUCH = 44;

for (const [width, height, top, bottom] of SIZES)
  for (const drunk of [false, true])
    describe(`quick draw at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
      const frame = sceneFrame({ width, height, top, bottom, drunk });
      const end = height - bottom;

      it("shows the word and the other word without one over the other", () => {
        const { pad, swap, foot, pencil } = readyLayout(frame);
        expect(pad.y).toBeGreaterThanOrEqual(frame.head);
        expect(pad.y + pad.height).toBeLessThanOrEqual(frame.base);
        expect(foot).toBeGreaterThan(70);
        expect(swap.height).toBeGreaterThanOrEqual(TOUCH);
        const beside = swap.x >= pad.x + pad.width;
        if (!beside) {
          expect(pad.y + foot).toBeLessThan(swap.y);
          // The pencil lies across the foot: at its highest it stays under the button.
          expect(swap.y + swap.height).toBeLessThan(pencil.y + pencil.thick * 0.6);
        }
        expect(swap.x).toBeGreaterThanOrEqual(0);
        expect(swap.x + swap.width).toBeLessThanOrEqual(width);
        expect(swap.width).toBeGreaterThan(120);
      });

      for (const seats of [2, 3, 4, 6, 7, 8, 12, 16])
        it(`keeps the sheet, the tools and ${seats} names apart`, () => {
          const board = drawLayout(frame, seats, drunk);
          const { pad, canvas, panel, pencil, grid, asking, aside } = board;
          expect(canvas.width).toBeGreaterThan(aside ? 280 : width * 0.8);
          expect(canvas.height).toBeGreaterThan(drunk ? 150 : 190);
          expect(pad.y).toBeGreaterThanOrEqual(pencil.y + pencil.thick);
          expect(pencil.x + pencil.length).toBeLessThan(width - board.count.right);
          if (aside) expect(pad.x + pad.width).toBeLessThanOrEqual(panel.x);
          else expect(pad.y + pad.height).toBeLessThanOrEqual(panel.y);
          expect(canvas.y - pad.y).toBeCloseTo(PAD.top);
          // Seven targets on one line, then either the names or one button.
          expect(board.tool).toBeGreaterThanOrEqual(TOUCH);
          expect(toolWidth(panel.width)).toBeGreaterThanOrEqual(TOUCH);
          if (!board.crowd) {
            const rows = Math.ceil(seats / grid.columns);
            expect(grid.cell + grid.gap).toBeGreaterThanOrEqual(TOUCH);
            expect(panel.y + 6 + board.padding + board.tool + 8 + 22 + rows * (grid.cell + grid.gap)).toBeLessThanOrEqual(end);
          } else {
            expect(board.button).toBeGreaterThanOrEqual(TOUCH);
            const rows = Math.ceil(seats / asking.grid.columns);
            expect(6 + board.padding + 44 + 4 + rows * (asking.grid.cell + asking.grid.gap)).toBeLessThanOrEqual(asking.height - bottom + 0.01);
            expect(asking.height).toBeLessThanOrEqual(height - frame.head);
            expect(asking.grid.cell + asking.grid.gap).toBeGreaterThanOrEqual(39);
          }
        });

      it("never squashes a drawing when the table or the phone changes", () => {
        const before = drawLayout(frame, 4, drunk).canvas;
        const ratio = before.width / before.height;
        for (const seats of [2, 5, 7, 9]) {
          const { canvas, pad, panel, aside } = drawLayout(frame, seats, drunk, ratio);
          expect(canvas.width / canvas.height).toBeCloseTo(ratio, 5);
          if (!aside) expect(pad.y + pad.height).toBeLessThanOrEqual(panel.y);
        }
        const turned = sceneFrame({ width: height, height: width, top: 0, bottom, drunk });
        const { canvas } = drawLayout(turned, 4, drunk, ratio);
        expect(canvas.width / canvas.height).toBeCloseTo(ratio, 5);
      });

      it("pins the sheet, its winner and the points between the header and the dock", () => {
        const { canvas } = drawLayout(frame, 6, drunk);
        const { sheet, board, points } = foundLayout(frame, canvas);
        expect(sheet.y).toBeGreaterThanOrEqual(frame.head);
        expect(sheet.x - sheet.width / 2).toBeGreaterThanOrEqual(0);
        expect(sheet.x + sheet.width / 2).toBeLessThanOrEqual(width);
        expect(sheet.y + sheet.height).toBeLessThanOrEqual(frame.base + 1);
        expect(points.y).toBeGreaterThanOrEqual(board.y + board.height);
        expect(points.y + points.height).toBeLessThanOrEqual(frame.base + 1);
        // The name covers the edge of the paper, not the word on it.
        if (!frame.wide) expect(board.y).toBeGreaterThanOrEqual(sheet.y + sheet.height - 12);
      });

      it("breaks the pencil under the title and above the slip", () => {
        const { canvas } = drawLayout(frame, 6, drunk);
        const paper = drunk ? 116 : 100;
        const { title, sheet, y, thick, left, right, x, slip } = brokenLayout(frame, canvas, "Temps écoulé pour Maximilienne.", paper);
        expect(title.y).toBeGreaterThanOrEqual(frame.head);
        expect(title.x + title.width).toBeLessThanOrEqual(width);
        if (!frame.wide) {
          expect(sheet.y).toBeGreaterThanOrEqual(title.y + title.height);
          expect(y + thick / 2).toBeLessThanOrEqual(height - slip.bottom - paper + 1);
        } else expect(slip.left).toBeGreaterThanOrEqual(title.x - 1);
        expect(slip.width).toBeLessThanOrEqual(DOCK_WIDTH);
        expect(x - left).toBeLessThanOrEqual(0);
        expect(x + right).toBeGreaterThan(x);
        // The word is written over the drawing, and the pencil lies on the drawing.
        expect(y - thick / 2).toBeGreaterThan(sheet.y + sheet.line);
      });
    });

describe("the pencil", () => {
  it("never gets shorter than the name on it", () => {
    for (const name of ["Jo", "Jade", "Maximilienne", "Jean-Christophe"])
      for (const [width, height, top, bottom] of SIZES) {
        const { pencil } = drawLayout(sceneFrame({ width, height, top, bottom, drunk: false }), 6, false);
        expect(nameEnd(name, pencil.thick)).toBeLessThan(pencil.length - tip(pencil.thick));
      }
  });
});

describe("the steps of a turn", () => {
  const at = (keys: Parameters<typeof bake>[0], ms: number) => poseAt(bake(keys), ms);
  const from = { x: -40, y: -300, s: 0.5 };

  it("brings the pad and the pencil to rest where they are drawn", () => {
    for (const keys of [padComes(500), padGrows({ x: 9, y: 9, sx: 0.8, sy: 0.9 })]) expect(at(keys, ARRIVE)).toMatchObject({ x: 0, y: 0, r: 0, sx: 1, sy: 1 });
    expect(at(pencilComes(400, -7), ARRIVE)).toMatchObject({ x: 0, y: 0, r: -7 });
    expect(at(pencilRises({ x: 5, y: 80, r: -7, sx: 1.5, sy: 1.5 }), GO)).toMatchObject({ x: 0, y: 0, r: 0, sx: 1, sy: 1 });
  });

  it("takes the sheet from the rings to the wall, and drops the empty pad once it is off", () => {
    const keys = tears({ x: 0, y: 40 }, 1.3);
    expect(at(keys, 0)).toMatchObject({ y: 40, sx: 1.3, r: 0 });
    expect(at(keys, FOUND.length)).toMatchObject({ x: 0, y: 0, sx: 1, r: PINNED });
    expect(at(padFalls(FOUND.falls, 900), FOUND.falls - 1).y).toBe(0);
    expect(at(padFalls(FOUND.falls, 900), FOUND.length).o).toBe(0);
  });

  it("shows one pencil, or two halves, never both", () => {
    for (let ms = 0; ms <= BROKEN.length; ms += 4) {
      const whole = at(swells(from), ms).o > 0;
      const halves = at(halfStays, ms).o > 0;
      if (ms < BREAK - 1) expect([ms, whole, halves]).toEqual([ms, true, false]);
      if (ms > BREAK) expect([ms, whole, halves]).toEqual([ms, false, true]);
    }
  });

  it("never leaves the table without the drawing", () => {
    const slides = sheetSlides({ x: 0, y: 30 }, 1.2);
    for (let ms = 0; ms <= BROKEN.length; ms += 4) expect(at(inkGoes, ms).o + at(slides, ms).o).toBeGreaterThan(0.98);
  });

  it("lets the buttons come once everything has landed", () => {
    const rest = pointFlies({ x: 3, y: 4, s: 1 });
    for (const [, until] of [FOUND.dock, BROKEN.dock].entries()) expect(until).toBeGreaterThan(520);
    expect(at(rest, BROKEN.dock)).toMatchObject({ x: 3, y: 4, sx: 1 });
    for (let i = 0; i < SPLINTERS.length; i++) expect(at(splinterFlies(i, 600), BROKEN.dock).o).toBe(0);
    expect(FOUND.dock).toBeGreaterThanOrEqual(FOUND.lands);
    expect(BROKEN.dock).toBeGreaterThan(BROKEN.slip);
  });
});
