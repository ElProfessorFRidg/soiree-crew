import { describe, expect, it } from "vitest";
import { sceneFrame } from "../frame";
import { bake, poseAt } from "../keys";
import { sentence } from "../sentence";
import { doors, SMALLEST, trapLayout } from "./layout";
import { blockFalls, DROP, sticksOut } from "./steps";

const NAMES = "Jade,Malik,Inès,Théo,Lou,Sam,Maximilienne,Zoé,Paul,Anna,Nour,Élodie,Hugo,Léa,Tom,Yanis".split(",");
const LONG = "liké une photo par erreur à trois heures du matin, puis passé une heure à hésiter à l'enlever.";
const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [360, 640, 24, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
] as const;

describe("the trapdoor machine", () => {
  for (const [width, height, top, bottom] of SIZES)
    for (const drunk of [false, true])
      it(`keeps its card, its names and its bin apart at ${width}x${height}${drunk ? ", drunk" : ""}`, () => {
        const frame = sceneFrame({ width, height, top, bottom, drunk });
        for (const count of [3, 4, 5, 6, 8, 11, 12, 16]) {
          const layout = trapLayout(frame, NAMES.slice(0, count), LONG, drunk);
          const { poster, cells, lip } = layout;
          expect(cells).toHaveLength(count);
          if (!frame.wide) expect(Math.min(...cells.map((c) => c.y))).toBeGreaterThanOrEqual(poster.y + poster.height);
          for (const cell of cells) {
            expect(cell.x).toBeGreaterThanOrEqual(0);
            expect(cell.x + cell.width).toBeLessThanOrEqual(width);
            expect(cell.y + cell.height).toBeLessThanOrEqual(lip);
            // Held sideways with sixteen people there is only so much height.
            if (!frame.wide) expect(cell.height + 6, `${count} people`).toBeGreaterThanOrEqual(43.5);
            expect(cell.block.name, `${count} people`).toBeGreaterThanOrEqual(frame.wide ? 13 : 15.5);
          }
          const words = sentence(LONG, "title", poster.width - 36, poster.height - poster.band - 50, 40, SMALLEST);
          expect(words.height).toBeLessThanOrEqual(poster.height - poster.band - 40);
        }
      });

  it("gives a long name the room of the short ones beside it", () => {
    const cells = doors({ x: 0, y: 0, width: 330, height: 260 }, NAMES.slice(0, 12), 1);
    const long = cells[6]!;
    expect(long.width).toBeGreaterThan(cells[7]!.width * 1.5);
  });
});

describe("the fall", () => {
  const frame = sceneFrame({ width: 390, height: 844, top: 47, bottom: 34, drunk: false });
  const layout = trapLayout(frame, NAMES.slice(0, 6), LONG, false);
  const middle = layout.machine.x + layout.machine.width / 2;
  it("starts where the block hung, and ends behind the front of the bin or half out of it, before the paper", () => {
    for (const count of [1, 2, 6])
      for (let index = 0; index < count; index++) {
        const track = bake(blockFalls(layout.cells[index]!, { middle, lip: layout.lip, index, count }));
        expect(poseAt(track, 0)).toMatchObject({ x: 0, y: 0, r: 0, o: 1 });
        expect(poseAt(track, DROP.slip + 60).o).toBe(sticksOut({ index, count }) ? 1 : 0);
      }
  });
});
