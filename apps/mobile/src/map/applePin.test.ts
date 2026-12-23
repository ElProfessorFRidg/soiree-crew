import { describe, expect, it } from "vitest";
import { avatarColor } from "@crew/design-tokens";
import type { VenueSummary } from "@/server/venueData";
import { applePin, deepTint } from "./applePin";

const bar: VenueSummary = { id: "v", name: "Le Zinc", kind: "bar", lat: 0, lng: 0, address: "", isHq: false, bossId: null, bossName: null, myPoints: 0, bossPoints: 0, explored: true, hereNow: 0 };

function contrastWithWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe("pins on Apple's map", () => {
  it("keeps white readable on every person's colour, and people apart", () => {
    const colours = [...new Set(Array.from({ length: 200 }, (_, n) => avatarColor(`person-${n}`)))];
    const tints = colours.map(deepTint);
    for (const tint of tints) expect(contrastWithWhite(tint)).toBeGreaterThan(3);
    expect(new Set(tints).size).toBe(tints.length);
  });

  it("shows the boss before anything else", () => {
    const pin = applePin({ ...bar, bossId: "u1", bossName: "Jade Roux", happyNow: true });
    expect(pin.monogram).toBe("JR");
    expect(pin.systemImage).toBeUndefined();
  });

  it("tells a new place, a known one, people there and happy hour apart", () => {
    const tints = [{ explored: false }, {}, { hereNow: 2 }, { happyNow: true }].map((more) => applePin({ ...bar, ...more }).tintColor);
    expect(new Set(tints).size).toBe(4);
    for (const tint of tints) expect(contrastWithWhite(tint)).toBeGreaterThan(3);
  });

  it("counts who is there in the title", () => {
    expect(applePin({ ...bar, hereNow: 3 }).title).toBe("Le Zinc · 3");
    expect(applePin(bar).title).toBe("Le Zinc");
  });

  it("does not count me among the friends who are there", () => {
    const alone = applePin({ ...bar, hereNow: 1, othersHere: 0 });
    expect(alone).toEqual(applePin(bar));
    expect(applePin({ ...bar, hereNow: 3, othersHere: 2 }).title).toBe("Le Zinc · 2");
  });
});
