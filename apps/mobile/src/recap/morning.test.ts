import { describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({ parties: [] as object[], shown: [] as string[] }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/server/crewData", () => ({ useCrewData: { getState: () => ({ parties: data.parties }) } }));
vi.mock("@/state/store", () => ({ useAppStore: { getState: () => ({ morningShown: data.shown }) } }));

import { morningParty } from "./morning";

const at = (hour: number, minute = 0) => new Date(2026, 11, 20, hour, minute).getTime();
const ended = (id: string, closedAt: number, change: object = {}) => ({ id, name: id, kind: "party", myResponse: "going", startsAt: closedAt - 6 * 3_600_000, endsAt: closedAt, closedAt, myArrivedAt: closedAt - 5 * 3_600_000, ...change });
const shownAt = (now: number, parties: object[], shown: string[] = []) => {
  data.parties = parties;
  data.shown = shown;
  return morningParty(now)?.id ?? null;
};

describe("the morning screen (QOL-20)", () => {
  it("comes the morning after a night", () => {
    expect(shownAt(at(9), [ended("night", at(3))])).toBe("night");
    expect(shownAt(at(9), [ended("night", at(3))], ["night"])).toBeNull();
    expect(shownAt(at(17), [ended("night", at(3))])).toBeNull();
  });

  it("is not for people still out: an after closed at dawn waits until they have slept", () => {
    const after = ended("after", at(6, 5));
    expect(shownAt(at(6, 6), [after])).toBeNull();
    expect(shownAt(at(11), [after])).toBe("after");
  });

  it("is not for a barbecue that ends in the afternoon, nor for a trip", () => {
    expect(shownAt(at(15, 31), [ended("bbq", at(15, 30))])).toBeNull();
    expect(shownAt(at(15, 45), [ended("brunch", at(11, 30))])).toBeNull();
    expect(shownAt(at(9), [ended("trip", at(3), { kind: "trip" })])).toBeNull();
  });

  it("is not for someone who never came, nor while the next party goes on", () => {
    expect(shownAt(at(9), [ended("night", at(3), { myArrivedAt: null })])).toBeNull();
    expect(shownAt(at(9), [ended("night", at(3), { myArrivedAt: undefined })])).toBe("night");
    const brunch = ended("brunch", at(14), { closedAt: null, startsAt: at(11) });
    expect(shownAt(at(12), [ended("night", at(3)), brunch])).toBeNull();
  });
});
