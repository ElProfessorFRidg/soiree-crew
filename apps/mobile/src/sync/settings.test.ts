import { describe, expect, it } from "vitest";
import { defaultPreferences } from "@crew/units";
import { pulledSettings, settingsToSend } from "./settings";
import type { Mutation, PendingMutation, StoredProfile } from "./types";

const phone = defaultPreferences({ languageTags: ["fr-FR"], region: "FR", uses24HourClock: true });
const profile = (weightKg: number): StoredProfile => ({ weightKg, bodyModel: "male", declaredBody: "male", healthConsentAt: 1 });
const queued = (mutation: Mutation): PendingMutation => ({ id: "k", mutation, createdAt: 1, attempts: 0 });

describe("signing in to an account that already has settings", () => {
  const account = { preferences: { ...phone, driverCategory: "novice" as const, legalCountry: "BE", personalLimit: 0.5 }, profile: profile(85) };

  it("takes the account's settings and sends none of the phone's", () => {
    const merged = pulledSettings({ preferences: phone, profile: profile(70) }, account, []);
    expect(merged).toEqual(account);
    expect(settingsToSend(merged, account, [])).toEqual([]);
  });

  it("fills in only the settings the account does not have", () => {
    const server = { preferences: { legalCountry: "BE" }, profile: profile(85) };
    const merged = pulledSettings({ preferences: phone, profile: null }, server, []);
    expect(merged.preferences).toEqual({ ...phone, legalCountry: "BE" });
    const [sent, ...others] = settingsToSend(merged, server, []);
    expect(others).toEqual([]);
    expect(sent?.kind === "preferences.set" && sent.patch).not.toHaveProperty("legalCountry");
    expect(sent?.kind === "preferences.set" && sent.patch.driverCategory).toBe("standard");
  });
});

describe("a new account", () => {
  it("receives the phone's settings and body profile", () => {
    const none = { preferences: null, profile: null };
    const merged = pulledSettings({ preferences: phone, profile: profile(70) }, none, []);
    expect(settingsToSend(merged, none, [])).toEqual([
      { kind: "profile.set", profile: profile(70), previous: profile(70) },
      { kind: "preferences.set", patch: phone, previous: phone },
    ]);
  });
});

describe("a change still in the queue", () => {
  it("is not undone by what the server answers", () => {
    const queue = [
      queued({ kind: "preferences.set", patch: { personalLimit: 0.3 }, previous: { personalLimit: null } }),
      queued({ kind: "profile.set", profile: profile(90), previous: profile(85) }),
    ];
    const merged = pulledSettings({ preferences: { ...phone, personalLimit: 0.3 }, profile: profile(90) }, { preferences: { ...phone, personalLimit: 0.8 }, profile: profile(85) }, queue);
    expect(merged.preferences.personalLimit).toBe(0.3);
    expect(merged.profile?.weightKg).toBe(90);
  });

  it("is not sent a second time", () => {
    const queue = [queued({ kind: "profile.set", profile: profile(90), previous: null })];
    expect(settingsToSend({ preferences: phone, profile: profile(90) }, { preferences: phone, profile: null }, queue)).toEqual([]);
  });
});
