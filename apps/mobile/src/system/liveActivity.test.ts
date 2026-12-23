import { describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ state: {} as object }));
vi.mock("react-native", () => ({ AppState: { addEventListener: () => undefined }, Platform: { OS: "ios" } }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", regionCode: "FR" }], getCalendars: () => [{ uses24hourClock: true }] }));
vi.mock("../../modules/crew-activity-tokens", () => ({}));
vi.mock("@/server/api", () => ({ api: async () => undefined }));
vi.mock("@/server/crewData", () => ({ useCrewData: { getState: () => ({ parties: [], live: {} }) } }));
vi.mock("@/server/session", () => ({ useSession: { getState: () => ({ session: null }) } }));
vi.mock("@/state/store", () => ({ useAppStore: { getState: () => store.state } }));
vi.mock("@/ui/Avatar", () => ({ initials: (name: string) => name.slice(0, 1) }));

import { defaultPreferences } from "@crew/units";
import type { LiveMember, LiveParty, Party } from "@/server/crewData";
import { buildNightPayload } from "./liveActivity";

const at = (hour: number, day = 19) => new Date(2026, 11, day, hour).getTime();
const party = (change: Partial<Party> = {}) => ({ id: "p", name: "Samedi", mood: "party", kind: "party", startsAt: at(21), endsAt: at(27), closedAt: null, myResponse: "going", ...change }) as Party;
const member = (userId: string, change: Partial<LiveMember> = {}) => ({ userId, displayName: userId, response: "going", homeSafeAt: null, arrivedAt: at(22), lastActivityAt: at(23), bac: null, ...change }) as LiveMember;
const payload = (members: LiveMember[], p = party(), now = at(24), drinks: object[] = []) => {
  store.state = { profile: null, drinks, water: [], preferences: { ...defaultPreferences({ languageTags: ["fr-FR"], region: "FR", uses24HourClock: true }), language: "fr" }, lockScreenNumbers: true };
  return buildNightPayload({ now, party: p, live: { party: p, members, serverTime: now, fetchedAt: now } as LiveParty, me: "me" })!;
};

describe("the night on the lock screen (HUB-02)", () => {
  it("counts who is there, not everyone who said yes", () => {
    expect(payload([member("me"), member("jade"), member("sofa", { arrivedAt: null, lastActivityAt: null })]).party!.hereN).toBe(2);
    const home = { homeSafeAt: at(24) };
    expect(payload([member("me", home), member("jade", home)]).party!.hereN).toBe(0);
  });

  it("offers \"I'm home\" until I said it", () => {
    expect(payload([member("me")]).actions.home).toEqual(expect.any(String));
    expect(payload([member("me", { homeSafeAt: at(24) }), member("jade")]).actions.home).toBeNull();
  });

  it("starts over each day of a trip, where a night out goes on past the morning", () => {
    const pint = (hour: number) => ({ id: `d${hour}`, kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: at(hour), loggedAt: at(hour), withFood: false });
    const upToBreakfast = (p: Party) => payload([member("me")], p, at(24 + 11), [pint(20), pint(24 + 10)]).drinksN;
    expect(upToBreakfast(party({ kind: "trip", startsAt: at(18), endsAt: at(18, 21) }))).toBe(1);
    expect(upToBreakfast(party({ startsAt: at(18), endsAt: at(24 + 12) }))).toBe(2);
  });
});
