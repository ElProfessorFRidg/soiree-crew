import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scheduled = vi.hoisted(() => new Map<string, number>());
const bodies = vi.hoisted(() => new Map<string, string>());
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
  scheduleNotificationAsync: async ({ identifier, content, trigger }: { identifier: string; content: { body: string }; trigger: { date: Date } }) => {
    scheduled.set(identifier, trigger.date.getTime());
    bodies.set(identifier, content.body);
  },
}));
vi.mock("@/notify/remote", () => ({ REMOTE_PUSH: false }));
vi.mock("@/location/outing", () => ({ cancelOutingNudge: async () => undefined }));

import { useAppStore } from "@/state/store";
import type { DrinkEntry } from "@/sync/types";
import { fr } from "@/i18n/fr";
import { providePartyNow } from "./context";
import { crossesPersonalLimit, muteUntilMorning, refreshReminders, shownAt } from "./reminders";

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
  bodies.clear();
  providePartyNow(() => null);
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

describe("one evening never speaks for another", () => {
  const DAY = 24 * 60;
  const water = (minutes: number) => ({ id: `w${minutes}`, at: start + minutes * MIN, sync: "saved" as const });
  /** Ten evenings of ten pints each, before tonight. */
  const before = Array.from({ length: 100 }, (_, i) => pint(-(Math.floor(i / 10) + 1) * DAY + (i % 10) * 10));

  it("counts tonight's drinks, not the hundred drunk since the last glass of water", async () => {
    // Water logged two evenings ago: this person writes theirs down.
    useAppStore.setState({ drinks: [...before, pint(0), pint(5), pint(10)], water: [water(-2 * DAY + 95)] });
    await at(11);
    const body = bodies.get("water-reminder")!;
    expect(body).toMatch(/3/);
    expect(body).not.toMatch(/\d{2}/);
  });

  it("never says how long ago a glass of water of another evening was", async () => {
    useAppStore.setState({ drinks: [...before, pint(0)], water: [water(-2 * DAY + 95)] });
    await at(1);
    expect(Object.values(fr.reminders.waterNone)).toContain(bodies.get("water-reminder"));
  });

  it("only offers a glass to someone who never logs their water", async () => {
    useAppStore.setState({ drinks: [...before, pint(0), pint(5), pint(10)], water: [] });
    await at(11);
    expect(Object.values(fr.reminders.waterAsk)).toContain(bodies.get("water-reminder"));
  });

  it("comes back later and later when nobody answers, and starts over after a glass", async () => {
    const shown = new Set<number>();
    const until = async (from: number, to: number) => {
      for (let minutes = from; minutes <= to; minutes += 5) {
        useAppStore.setState({ drinks: [0, 5, 60, 120, 150].filter((m) => m <= minutes).map(pint) });
        await at(minutes);
        const { shownAt } = useAppStore.getState().waterReminder;
        if (shownAt !== null) shown.add((shownAt - start) / MIN);
      }
    };
    await until(6, 170);
    const times = [...shown];
    const gaps = times.slice(1).map((time, i) => time - times[i]!);
    expect(gaps.length).toBeGreaterThanOrEqual(2);
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThan(gaps[i]!));

    useAppStore.setState({ water: [water(171)] });
    await at(172);
    expect(useAppStore.getState().waterReminder.ignored).toBe(0);
  });

  it("leaves the morning alone: no water reminder three hours after the last glass", async () => {
    useAppStore.setState({ drinks: [0, 20, 40, 60, 80, 100].map(pint) });
    await at(100 + 179);
    expect(scheduled.has("water-reminder")).toBe(true);
    await at(100 + 181);
    expect(scheduled.has("water-reminder")).toBe(false);
  });

  it("goes quiet once home, until something is drunk again", async () => {
    useAppStore.setState({ drinks: [pint(0), pint(5), pint(10)] });
    await at(11);
    expect(scheduled.has("water-reminder")).toBe(true);
    providePartyNow(() => ({ liveSince: start, homeSafeAt: start + 20 * MIN }));
    await at(21);
    expect([...scheduled.keys()]).toEqual(["morning-after"]);
    useAppStore.setState((s) => ({ drinks: [...s.drinks, pint(30)] }));
    await at(31);
    expect(scheduled.has("water-reminder")).toBe(true);
    expect(scheduled.has("ride-reminder")).toBe(false);
  });

  it("asks how the night was only after a real night", async () => {
    useAppStore.setState({ drinks: [pint(0)] });
    await at(1);
    expect(scheduled.has("morning-after")).toBe(false);
    useAppStore.setState({ drinks: [pint(0), pint(30), pint(60)] });
    await at(61);
    expect(new Date(scheduled.get("morning-after")!).getHours()).toBeLessThanOrEqual(12);
  });

  it("does not speak of food at ten in the evening because of a glass at lunch", async () => {
    useAppStore.setState({ drinks: [pint(-9 * 60), pint(0)] });
    await at(1);
    expect(scheduled.get("food-reminder")).toBeGreaterThanOrEqual(start + 119 * MIN);
  });

  it("reads the time of a notification in seconds (iOS) and in milliseconds (Android)", () => {
    expect(shownAt(start / 1000)).toBe(start);
    expect(shownAt(start)).toBe(start);
  });
});
