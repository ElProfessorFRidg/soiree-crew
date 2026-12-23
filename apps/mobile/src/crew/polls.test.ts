import { describe, expect, it } from "vitest";
import { bestSlot, isOver, leadingSlot } from "./polls";

const yes = (n: number) => Array.from({ length: n }, (_, i) => ({ userId: `u${i}`, answer: "yes" as const }));
const slot = (id: string, startsAt: number, votes: number) => ({ id, startsAt, endsAt: startsAt + 6, answers: yes(votes) });

describe("the nights of a poll", () => {
  const slots = [slot("friday", 10, 3), slot("saturday", 34, 1), slot("sunday", 58, 2)];
  it("offers the most wanted night among those still ahead", () => {
    expect(bestSlot(slots, 0)?.id).toBe("friday");
    expect(bestSlot(slots, 20)?.id).toBe("sunday");
    expect(bestSlot(slots, 100)).toBeNull();
  });
  it("pushes a night only once the crew leans towards it", () => {
    expect(leadingSlot(slots, 0)?.id).toBe("friday");
    expect(leadingSlot([slot("late", 50, 2), slot("soon", 20, 2)], 0)).toBeNull();
    // The person who asked saying yes to their own date is not the crew leaning.
    expect(leadingSlot([slot("late", 50, 1), slot("soon", 20, 0)], 0)).toBeNull();
  });
  it("keeps a night that has started and is not over", () => {
    expect(isOver(slots[0]!, 12)).toBe(false);
    expect(isOver(slots[0]!, 16)).toBe(true);
  });
  it("prefers the soonest of two equal nights", () => {
    expect(bestSlot([slot("late", 50, 1), slot("soon", 20, 1)], 0)?.id).toBe("soon");
  });
});
