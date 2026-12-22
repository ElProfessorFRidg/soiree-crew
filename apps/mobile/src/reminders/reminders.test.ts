import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scheduled = vi.hoisted(() => new Map<string, number>());
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", regionCode: "FR" }], getCalendars: () => [{ uses24hourClock: true }] }));
vi.mock("expo-secure-store", () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "b", getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));
vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationHandler: () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  getPermissionsAsync: async () => ({ granted: true }),
  getAllScheduledNotificationsAsync: async () => [],
  dismissNotificationAsync: async () => undefined,
  cancelScheduledNotificationAsync: async (id: string) => void scheduled.delete(id),
  scheduleNotificationAsync: async ({ identifier, trigger }: { identifier: string; trigger: { date: Date } }) => void scheduled.set(identifier, trigger.date.getTime()),
}));
vi.mock("@/notify/remote", () => ({ REMOTE_PUSH: false }));
vi.mock("@/location/outing", () => ({ cancelOutingNudge: async () => undefined }));

import { useAppStore } from "@/state/store";
import type { DrinkEntry } from "@/sync/types";
import { crossesPersonalLimit, muteUntilMorning, refreshReminders } from "./reminders";

const MIN = 60_000;
const start = new Date(2026, 5, 20, 22, 0).getTime();
const pint = (minutes: number): DrinkEntry => ({
  id: `d${minutes}`, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.08, consumedAt: start + minutes * MIN, loggedAt: start + minutes * MIN, withFood: false, sync: "saved",
});
const at = async (minutes: number) => {
  vi.setSystemTime(start + minutes * MIN);
  for (const [id, time] of scheduled) if (time <= Date.now()) scheduled.delete(id);
  await refreshReminders();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  scheduled.clear();
  vi.setSystemTime(start);
  const initial = useAppStore.getInitialState();
  useAppStore.setState({
    ...initial,
    hydrated: true,
    profile: { weightKg: 60, bodyModel: "female", declaredBody: "female", healthConsentAt: 1 },
    preferences: { ...initial.preferences, personalLimit: 0.5, warnNearLimit: true, waterReminderMinutes: 60 },
  });
});
afterEach(() => vi.useRealTimers());

describe("tonight's reminders", () => {
  it("warns before the limit once, whatever is drunk after, and never once the level is falling", async () => {
    useAppStore.setState({ drinks: [pint(0), pint(5)] });
    await at(6);
    const warned = scheduled.get("limit-reminder")!;
    expect(warned).toBeGreaterThan(start + 6 * MIN);
    expect(crossesPersonalLimit().crosses).toBe(true);

    const after = (warned - start) / MIN + 1;
    useAppStore.setState((s) => ({ drinks: [...s.drinks, pint(after)] }));
    await at(after + 1);
    expect(scheduled.has("limit-reminder")).toBe(false);

    useAppStore.setState({ limitWarnedAt: null });
    await at(300);
    expect(scheduled.has("limit-reminder")).toBe(false);
    expect(crossesPersonalLimit()).toEqual({ crosses: false, at: null });
  });

  it("reminds of water even when the app is opened every ten minutes", async () => {
    useAppStore.setState({ drinks: [pint(0), pint(5)] });
    const seen = new Set<number>();
    for (let minutes = 6; minutes <= 96; minutes += 10) {
      await at(minutes);
      const { shownAt } = useAppStore.getState().waterReminder;
      if (shownAt !== null) seen.add(shownAt);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it("forgets what the mute took back", async () => {
    useAppStore.setState({ drinks: [pint(0), pint(5)] });
    await at(6);
    await muteUntilMorning();
    expect(scheduled.has("water-reminder") || scheduled.has("limit-reminder")).toBe(false);
    expect(useAppStore.getState()).toMatchObject({ limitWarnedAt: null, waterReminder: { pendingAt: null, shownAt: null } });
  });
});
