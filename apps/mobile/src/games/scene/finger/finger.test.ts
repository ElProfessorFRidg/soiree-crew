import { describe, expect, it } from "vitest";
import { FINGER_SETTLE_MS } from "@crew/games";
import { sceneFrame } from "../frame";
import { biggest, endPlace, heroPlace, tiles, TIP, tooManyFor, TRAP, trapScale } from "./layout";
import { dudAt, heatAt, HIT, SNAP, twitches } from "./steps";

const SIZES = [
  [375, 667, 20, 0],
  [390, 844, 47, 34],
  [320, 568, 20, 0],
  [820, 1180, 24, 20],
  [844, 390, 0, 21],
] as const;
const frames = SIZES.flatMap(([width, height, top, bottom]) => [false, true].map((drunk) => sceneFrame({ width, height, top, bottom, drunk })));

describe("where the words go once a finger is chosen", () => {
  it("never puts them, or the paper, on the finger, and never out of the table", () => {
    for (const frame of frames)
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 10; j++) {
          const at = { x: 24 + ((frame.width - 48) * i) / 10, y: frame.head + 20 + ((frame.room - 40) * j) / 10 };
          const { words, slip } = endPlace(frame, at);
          const paperTop = words.y + words.height + 8;
          const paperBottom = frame.height - slip.bottom;
          expect(words.y).toBeGreaterThanOrEqual(frame.head);
          expect(paperBottom).toBeLessThanOrEqual(frame.base);
          const beside = at.x < words.x - TIP + 1 || at.x > words.x + words.width + TIP - 1;
          const clear = at.y >= paperBottom || at.y <= words.y || beside;
          expect(clear, `${frame.width}x${frame.height} ${Math.round(at.x)},${Math.round(at.y)}: ${words.y} to ${paperBottom}, ${paperTop}`).toBe(true);
        }
  });
});

describe("the traps", () => {
  it("shrink until two of them do not hide each other", () => {
    const frame = frames[2]!;
    const far = trapScale([{ x: 60, y: 200 }, { x: 330, y: 560 }], frame);
    expect(far).toBe(biggest(frame));
    const near = trapScale([{ x: 100, y: 300 }, { x: 190, y: 330 }], frame);
    expect(near).toBeLessThan(far);
    expect(near * (TRAP.right - TRAP.left)).toBeLessThanOrEqual(90);
  });
  it("keep a big one inside the table before anybody plays", () => {
    for (const frame of frames) {
      const { y, k } = heroPlace(frame);
      expect(y + TRAP.top * k).toBeGreaterThanOrEqual(frame.head);
      expect(y + TRAP.bottom * k).toBeLessThanOrEqual(frame.base);
    }
  });
  it("covers the floor on any screen", () => {
    for (const frame of frames) expect(tiles(frame).length).toBeGreaterThan(100);
  });
});

describe("the wait and the snap", () => {
  it("never starts a twitch before the last one of the same trap has ended, and is still when the phone picks", () => {
    for (const count of [2, 3, 5, 10])
      for (const { bar, board } of twitches(count)) {
        for (const keys of [bar, board]) for (let i = 1; i < keys.length; i++) expect(keys[i]!.at).toBeGreaterThanOrEqual(keys[i - 1]!.at);
        expect(bar.at(-1)!.at).toBeLessThanOrEqual(FINGER_SETTLE_MS + 20);
        expect(board.at(-1)).toMatchObject({ r: 0 });
      }
  });
  it("lets every other trap go before the real one, whatever the number of fingers", () => {
    for (const others of [1, 4, 9]) for (let i = 0; i < others; i++) expect(dudAt(i, others) + 70).toBeLessThan(HIT - 20);
    expect(SNAP.lock).toBeGreaterThanOrEqual(900);
  });
  it("warms the floor twice", () => {
    expect([0, 700, 1_500].map(heatAt)).toEqual([0, 1, 2]);
  });
});

it("only warns about an iPhone's five fingers when there are more people than that", () => {
  expect(tooManyFor(5, true)).toBe(false);
  expect(tooManyFor(6, true)).toBe(true);
  expect(tooManyFor(9, false)).toBe(false);
});
