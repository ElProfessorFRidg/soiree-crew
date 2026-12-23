import { describe, expect, it } from "vitest";
import { polar, ring, signs, wedge } from "./arcs";
import { bezier, CURVES } from "./curves";
import { sceneFrame } from "./frame";
import { bake, later, poseAt } from "./keys";

describe("a part moved by keys", () => {
  const keys = [
    { at: 100, x: 10, s: 0.5, o: 0 },
    { at: 200, x: 30, sx: 1, o: 1 },
    { at: 300, y: 8 },
  ];
  it("waits in its first pose, goes through every key, and stays in the last one", () => {
    const track = bake(keys);
    expect(poseAt(track, 0)).toEqual({ x: 10, y: 0, r: 0, sx: 0.5, sy: 0.5, o: 0 });
    expect(poseAt(track, 150).x).toBeCloseTo(20, 2);
    expect(poseAt(track, 200)).toEqual({ x: 30, y: 0, r: 0, sx: 1, sy: 0.5, o: 1 });
    expect(poseAt(track, 9_999)).toEqual({ x: 30, y: 8, r: 0, sx: 1, sy: 0.5, o: 1 });
    expect(poseAt(bake(later(keys, 50)), 250)).toEqual(poseAt(track, 200));
    expect(poseAt(bake([{ at: 40, x: 3 }]), 900).x).toBe(3);
  });

  it("starts and ends where it says on every curve", () => {
    for (const [a, b, c, d] of Object.values(CURVES)) {
      expect(bezier(0, a, b, c, d)).toBeCloseTo(0, 3);
      expect(bezier(1, a, b, c, d)).toBeCloseTo(1, 3);
    }
  });
});

describe("arcs and letters", () => {
  it("turns clockwise from the top", () => {
    expect(polar(0, 10)[1]).toBeCloseTo(-10);
    expect(polar(90, 10)[0]).toBeCloseTo(10);
    expect(wedge(0, 200, 50) + ring(0, 200, 50, 20)).not.toContain("NaN");
  });

  it("never cuts an accent or a flag from its letter", () => {
    expect(signs("Élo\u0301die")).toHaveLength(6);
    expect(signs("Zoé")).toEqual(["Z", "o", "é"]);
    expect(signs("A👩‍🚀!")).toEqual(["A", "👩‍🚀", "!"]);
    expect(signs("👍🏽")).toHaveLength(1);
  });
});

describe("the frame of a scene", () => {
  it("leaves the drawing more than half of an upright screen, and never overlaps the dock", () => {
    for (const [width, height, top, bottom] of [[390, 844, 59, 34], [375, 667, 20, 0], [360, 640, 24, 0], [820, 1180, 24, 20], [844, 390, 0, 21]] as const)
      for (const drunk of [false, true]) {
        const f = sceneFrame({ width, height, top, bottom, drunk });
        expect(f.base + f.dock).toBe(height);
        expect(f.room).toBe(f.base - f.head);
        expect(f.room / height).toBeGreaterThan(f.wide ? 0.45 : 0.62);
      }
  });
});
