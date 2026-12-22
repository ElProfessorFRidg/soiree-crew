import type { UserPreferences } from "@crew/units";
import type { Mutation, PendingMutation, StoredProfile } from "./types";

interface Settings {
  preferences: UserPreferences;
  profile: StoredProfile | null;
}
/** What the server answers: null when nothing changed since the cursor, or when it has none. */
interface ServerSettings {
  preferences: Partial<UserPreferences> | null;
  profile: StoredProfile | null;
}

function waiting(queue: readonly PendingMutation[]): { preferences: Partial<UserPreferences>; profile: boolean } {
  const preferences: Partial<UserPreferences> = {};
  let profile = false;
  for (const { mutation } of queue) {
    if (mutation.kind === "preferences.set") Object.assign(preferences, mutation.patch);
    if (mutation.kind === "profile.set") profile = true;
  }
  return { preferences, profile };
}

/** The account's settings over this phone's, except what was changed here and still waits to be sent. */
export function pulledSettings(current: Settings, server: ServerSettings, queue: readonly PendingMutation[]): Settings {
  const mine = waiting(queue);
  return {
    preferences: server.preferences ? { ...current.preferences, ...server.preferences, ...mine.preferences } : current.preferences,
    profile: mine.profile ? current.profile : (server.profile ?? current.profile),
  };
}

/** First sync with an account: this phone's settings go up only where the account has none. */
export function settingsToSend(current: Settings, server: ServerSettings, queue: readonly PendingMutation[]): Mutation[] {
  const mine = waiting(queue);
  const mutations: Mutation[] = [];
  if (current.profile && !server.profile && !mine.profile) mutations.push({ kind: "profile.set", profile: current.profile, previous: current.profile });
  const known = { ...server.preferences, ...mine.preferences };
  const patch: Partial<UserPreferences> = Object.fromEntries(Object.entries(current.preferences).filter(([key]) => !(key in known)));
  if (Object.keys(patch).length) mutations.push({ kind: "preferences.set", patch, previous: patch });
  return mutations;
}
