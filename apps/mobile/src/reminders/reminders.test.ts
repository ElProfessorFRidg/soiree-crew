import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scheduled = vi.hoisted(() => new Map<string, number>());
const bodies = vi.hoisted(() => new Map<string, string>());
const urls = vi.hoisted(() => new Map<string, string | undefined>());
const push = vi.hoisted(() => ({ on: false }));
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
  getAllScheduledNotificationsAsync: async () => [...scheduled.keys()].map((identifier) => ({ identifier })),
  dismissNotificationAsync: async () => undefined,
  cancelScheduledNotificationAsync: async (id: string) => void scheduled.delete(id),
  scheduleNotificationAsync: async ({ identifier, content, trigger }: { identifier: string; content: { body: string; data?: { url?: string } }; trigger: { date: Date } | null }) => {
    scheduled.set(identifier, trigger?.date.getTime() ?? Date.now());
    bodies.set(identifier, content.body);
    urls.set(identifier, content.data?.url);
  },
}));
vi.mock("@/notify/remote", () => ({
  get REMOTE_PUSH() {
    return push.on;
  },
}));
vi.mock("@/location/outing", () => ({ cancelOutingNudge: async () => undefined }));

import { useAppStore } from "@/state/store";
import type { DrinkEntry } from "@/sync/types";
import { fr } from "@/i18n/fr";
import { providePartyNow } from "./context";
import { cancelHomeCheck, crossesPersonalLimit, muteUntilMorning, notifyRecapReady, refreshReminders, scheduleBirthdayReminders, scheduleHomeCheck, schedulePartyReminders, scheduleStopReminders, shownAt, takeBackRecap } from "./reminders";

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
  urls.clear();
  push.on = false;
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
    providePartyNow(() => ({ id: "night", liveSince: start, homeSafeAt: start + 20 * MIN }));
    await at(21);
    expect([...scheduled.keys()]).toEqual(["morning-after"]);
    useAppStore.setState((s) => ({ drinks: [...s.drinks, pint(30)] }));
    await at(31);
    expect(scheduled.has("water-reminder")).toBe(true);
    expect(scheduled.has("ride-reminder")).toBe(false);
  });

  it("opens tonight's party from the ride and the morning reminders, and nothing empty without one", async () => {
    useAppStore.setState({ drinks: [0, 10, 20, 30, 40].map(pint) });
    await at(41);
    expect([urls.get("ride-reminder"), urls.get("morning-after")]).toEqual(["/(tabs)", "/morning"]);
    providePartyNow(() => ({ id: "night", liveSince: start, homeSafeAt: null }));
    await at(42);
    expect([urls.get("ride-reminder"), urls.get("morning-after")]).toEqual(["/home?id=night", "/morning?id=night"]);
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

describe("a crew mate's birthday (QOL-21)", () => {
  const jade = { userId: "jade", name: "Jade", date: "2026-06-26", crewId: "coloc" };
  it("is announced until its party exists, then not any more", async () => {
    await scheduleBirthdayReminders([jade]);
    expect([...scheduled.keys()]).toEqual(["birthday-jade-2026-06-26"]);
    await scheduleBirthdayReminders([{ ...jade, planned: true }]);
    expect(scheduled.size).toBe(0);
  });

  it("is not announced from another crew we share when one of them has the party", async () => {
    await scheduleBirthdayReminders([jade, { ...jade, crewId: "lycee", planned: true }]);
    expect(scheduled.size).toBe(0);
  });
});

describe("a party I said yes to (N-06)", () => {
  const plan = (change: object = {}) =>
    schedulePartyReminders([{ id: "p", name: "Samedi", mood: "party", crewName: "Les nuls", startsAt: start + 180 * MIN, closedAt: null, myResponse: "going", ...change }]);

  it("follows a party that is moved", async () => {
    await plan();
    expect(scheduled.get("party-soon-p")).toBe(start + 120 * MIN);
    await plan({ startsAt: start + 270 * MIN });
    expect(scheduled.get("party-soon-p")).toBe(start + 210 * MIN);
  });

  it("says where once it is known, and stays quiet when the reminder is switched off", async () => {
    await plan({ place: "Le Zinc" });
    expect(bodies.get("party-soon-p")).toContain("Le Zinc");
    useAppStore.setState({ partyReminderOn: false });
    await plan({ place: "Le Zinc" });
    expect(scheduled.has("party-soon-p")).toBe(false);
    useAppStore.setState({ partyReminderOn: true });
  });

  it("names whoever invited me when the crew is not mine, and nobody rather than a blank", async () => {
    // Eight wordings, picked from the id: every one of them has to hold.
    for (let n = 0; n < 40; n++) {
      await plan({ id: `g${n}`, crewName: "", guest: { invitedBy: "Ana", mayBringCrew: false } });
      expect(bodies.get(`party-soon-g${n}`)).not.toMatch(/avec \.|^ |  |\. {2}/);
      await plan({ id: `g${n}`, crewName: "", guest: { invitedBy: null, mayBringCrew: false } });
      expect(bodies.get(`party-soon-g${n}`)).toBe(fr.reminders.partySoonAlone);
    }
    const said = [...Array(40).keys()].map((n) => `h${n}`);
    for (const id of said) await plan({ id, crewName: "", guest: { invitedBy: "Ana", mayBringCrew: false } });
    expect(said.some((id) => bodies.get(`party-soon-${id}`)!.includes("Ana"))).toBe(true);
  });
});

describe("the next stop of the night (N-43)", () => {
  const bar = { id: "bar", partyId: "p", name: "Le Zinc", at: start + 90 * MIN };
  it("comes a quarter of an hour before, follows a stop that moves and goes with one that is removed", async () => {
    await scheduleStopReminders([bar]);
    expect(scheduled.get("stop-bar")).toBe(start + 75 * MIN);
    expect(bodies.get("stop-bar")).toBe("Le Zinc");
    expect(urls.get("stop-bar")).toBe("/plan?partyId=p");
    await scheduleStopReminders([{ ...bar, at: start + 120 * MIN }]);
    expect(scheduled.get("stop-bar")).toBe(start + 105 * MIN);
    await scheduleStopReminders([]);
    expect(scheduled.has("stop-bar")).toBe(false);
  });

  it("says nothing for a stop that is almost here, nor once reminders are muted until the morning", async () => {
    await scheduleStopReminders([{ ...bar, at: start + 10 * MIN }]);
    expect(scheduled.size).toBe(0);
    useAppStore.setState({ remindersMutedUntil: start + 600 * MIN });
    await scheduleStopReminders([bar]);
    expect(scheduled.size).toBe(0);
  });
});

describe("the end of the night, told by the phone (N-25, O-41)", () => {
  const night = { id: "p", name: "", mood: "party", endsAt: start + 300 * MIN };

  it("asks whether I am home at the end, by the party's mood when it has no name", async () => {
    await scheduleHomeCheck(night);
    expect(scheduled.get("home-check-p")).toBe(night.endsAt);
    for (let n = 0; n < 40; n++) {
      await scheduleHomeCheck({ ...night, id: `n${n}` });
      expect(bodies.get(`home-check-n${n}`)).not.toMatch(/^[ :,.]|  |« »|«\u00a0\u00a0»/);
    }
    await cancelHomeCheck("p");
    expect(scheduled.has("home-check-p")).toBe(false);
  });

  it("leaves the question to the server when it can push it", async () => {
    await scheduleHomeCheck(night);
    push.on = true;
    await scheduleHomeCheck(night);
    expect(scheduled.has("home-check-p")).toBe(false);
  });

  it("waits until a party ended by hand can no longer be taken back, then says the recap is ready", async () => {
    const noon = start - 10 * 60 * MIN;
    vi.setSystemTime(noon);
    await notifyRecapReady({ id: "p", name: "Samedi", mood: "party", closedAt: noon });
    expect(scheduled.get("recap-p")).toBe(noon + 5 * MIN);
    await takeBackRecap("p");
    expect(scheduled.has("recap-p")).toBe(false);
    await notifyRecapReady({ id: "p", name: "Samedi", mood: "party", closedAt: noon + 60 * MIN });
    expect(scheduled.has("recap-p")).toBe(true);
  });
});
