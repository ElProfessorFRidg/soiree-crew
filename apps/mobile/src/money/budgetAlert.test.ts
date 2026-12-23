import { beforeEach, describe, expect, it, vi } from "vitest";

const HOUR = 3_600_000;
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("@/motion/haptics", () => ({ haptic: { error: () => undefined } }));
vi.mock("@/i18n", () => ({ createTranslator: () => ({ locale: "fr-FR", t: (key: string) => key }) }));
const world = vi.hoisted(() => ({
  toasts: [] as string[],
  spent: 0,
  kind: "party",
  preferences: { partyBudget: 3_000, currency: "EUR", language: "fr", dayBoundaryHour: 6 },
}));
vi.mock("@/ui/Toast", () => ({ showToast: (spec: { message: string }) => void world.toasts.push(spec.message) }));
vi.mock("@/state/store", () => ({ useAppStore: { getState: () => ({ preferences: world.preferences }) } }));
vi.mock("@/server/moneyData", () => ({ fetchPartySpend: async () => ({ spent: [{ currency: "EUR", amount: world.spent }] }) }));
vi.mock("@/server/crewData", () => ({
  useCrewData: { getState: () => ({ parties: [{ id: "p", kind: world.kind, myResponse: "going", closedAt: null, startsAt: Date.now() - 48 * HOUR, endsAt: Date.now() + 48 * HOUR }] }) },
}));

import { checkBudget, useBudgetAlerts } from "./budgetAlert";

const spend = async (amount: number) => {
  world.spent = amount;
  world.toasts = [];
  await checkBudget();
  return world.toasts;
};

beforeEach(() => {
  vi.useRealTimers();
  useBudgetAlerts.setState({ warned: {} });
  world.kind = "party";
  world.preferences.partyBudget = 3_000;
});

describe("the budget alert (N-20)", () => {
  it("says each step once, and starts again when the budget changes", async () => {
    expect(await spend(3_000)).toEqual(["money.budgetAlertOver"]);
    expect(await spend(3_100)).toEqual([]);
    world.preferences.partyBudget = 6_000;
    expect(await spend(5_400)).toEqual(["money.budgetAlertNear"]);
    expect(await spend(6_000)).toEqual(["money.budgetAlertOver"]);
  });

  it("starts again each evening of a trip, not each evening of a party", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 10, 22) });
    world.kind = "trip";
    expect(await spend(3_000)).toEqual(["money.budgetAlertOver"]);
    vi.setSystemTime(new Date(2026, 6, 11, 2));
    expect(await spend(3_000)).toEqual([]);
    vi.setSystemTime(new Date(2026, 6, 11, 22));
    expect(await spend(3_000)).toEqual(["money.budgetAlertOver"]);
    world.kind = "party";
    expect(await spend(3_000)).toEqual(["money.budgetAlertOver"]);
    vi.setSystemTime(new Date(2026, 6, 12, 22));
    expect(await spend(3_000)).toEqual([]);
  });
});
