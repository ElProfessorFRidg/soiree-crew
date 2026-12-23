import { describe, expect, it, vi } from "vitest";

vi.mock("@/state/store", () => ({ useAppStore: { getState: () => ({ copyVariants: {} }), setState: () => undefined } }));
const { freshVariants } = await import("./variants");

describe("lines with variants (SLOP-11)", () => {
  it("brings a line back only after half of the pool", () => {
    expect(freshVariants(8, [])).toHaveLength(8);
    expect(freshVariants(8, [3])).not.toContain(3);
    expect(freshVariants(8, [1, 2, 3, 4])).toEqual([5, 6, 7, 8]);
    // Older than half of the pool: free again.
    expect(freshVariants(8, [1, 2, 3, 4, 5])).toEqual([1, 6, 7, 8]);
  });

  it("always leaves something to say", () => {
    for (const count of [4, 5, 6, 8, 12, 20]) expect(freshVariants(count, Array.from({ length: 40 }, (_, i) => (i % count) + 1)).length).toBeGreaterThan(0);
  });
});
