import { describe, expect, it } from "vitest";
import { drawForfeit, leveledDeck } from "./deck";
import { buildBigDeck } from "./games/bigDeck";
import { buildPointBlankDeck } from "./games/pointBlank";
import { contentFor } from "./content";
import { seededRandom } from "./random";

const content = contentFor("fr");

describe("a second game the same evening", () => {
  it("starts with the cards nobody has seen, then the oldest", () => {
    const first = leveledDeck(content.neverEver, "hard", null, seededRandom(1)).map((c) => c.value);
    const seen = new Map([...first.slice(0, 10).map((t) => [t, 2] as const), ...first.slice(10, 15).map((t) => [t, 1] as const)]);
    const again = leveledDeck(content.neverEver, "hard", null, seededRandom(2), "", (t) => seen.get(t) ?? 0).map((c) => c.value);
    expect(new Set(again)).toEqual(new Set(first));
    expect(again.slice(0, first.length - 15).some((t) => seen.has(t))).toBe(false);
    expect(new Set(again.slice(-10))).toEqual(new Set(first.slice(0, 10)));
  });

  it("deals other cards than the first when the deck is long enough", () => {
    const big = buildBigDeck(content.bigDeck, "normal", 40, seededRandom(3)).map((c) => c.text);
    const nextBig = buildBigDeck(content.bigDeck, "normal", 40, seededRandom(4), (t) => (big.includes(t) ? 1 : 0)).map((c) => c.text);
    const all = Object.values(content.bigDeck).reduce((n, kind) => n + kind.normal.length, 0);
    expect(nextBig.filter((t) => big.includes(t))).toHaveLength(Math.max(0, 80 - all));
    const secret = (rng: number, seen?: (t: string) => number) => buildPointBlankDeck(content.pointBlank, "extreme", 20, seededRandom(rng), seen).filter((c) => c.secret).map((c) => c.text);
    const read = secret(5);
    expect(secret(6, (t) => (read.includes(t) ? 1 : 0)).some((t) => read.includes(t))).toBe(false);
  });

  it("does not give the same forfeit twice before the others have come up", () => {
    const seen = new Map<string, number>();
    const rng = seededRandom(7);
    const drawn = content.forfeits.small.map((_, i) => {
      const text = drawForfeit(content.forfeits, "small", rng, (t) => seen.get(t) ?? 0);
      seen.set(text, i + 1);
      return text;
    });
    expect(new Set(drawn).size).toBe(content.forfeits.small.length);
  });
});
