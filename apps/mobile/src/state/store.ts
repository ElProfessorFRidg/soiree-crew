import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { AppState as RNAppState, Platform } from "react-native";
import { getCalendars, getLocales } from "expo-localization";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { keptCopyFor } from "@/system/keptCopy";
import type { FoodLevel, UiLevel, UiLevelState } from "@crew/bac";
import { defaultPreferences, type UserPreferences } from "@crew/units";
import type { VaultItem } from "@/vault/vault";
import type { CustomDrink, DrinkPreset } from "@/drinks/presets";
import type { DrinkEntry, Mutation, PendingMutation, StoredProfile, SyncState, WaterEntry } from "@/sync/types";
import type { FirstRun, OnboardingDraft } from "@/onboarding/flow";
import type { Audience, VisibilityKey } from "@/onboarding/visibility";
import type { WaterReminder } from "@/reminders/timing";
import { withDeadline } from "@/system/launchGuard";
import type { ThemeChoice } from "@/theme/choice";
import { guardedStorage } from "./guardedStorage";
import { reduceMutation, withEarlyWrites } from "./mutations";

function deviceDefaults(): UserPreferences {
  const locales = getLocales();
  const calendar = getCalendars()[0];
  return defaultPreferences({
    languageTags: locales.map((locale) => locale.languageTag),
    region: locales[0]?.regionCode ?? null,
    uses24HourClock: calendar?.uses24hourClock ?? null,
  });
}

export interface AppState {
  hydrated: boolean;
  /** The saved state could not be read: the app runs without it, and nothing is saved over it. */
  loadFailed: boolean;
  ageConfirmedAt: number | null;
  profile: StoredProfile | null;
  preferences: UserPreferences;
  drinks: DrinkEntry[];
  water: WaterEntry[];
  customDrinks: CustomDrink[];
  manualLevel: UiLevel | null;
  levelState: UiLevelState | null;
  outbox: PendingMutation[];
  /** Server time of the last delta sync. */
  syncCursor: number | null;
  /** SEC-08: when the account's health consent was last withdrawn, on the server's clock. */
  healthWithdrawnAt: number | null;
  /** Set once the history logged before the account was sent to the server. */
  uploadedToServerAt: number | null;
  /** Account the local history belongs to; null while it only lives on this phone. */
  accountUserId: string | null;
  /** Parties whose morning-after screen was already shown or dismissed (QOL-20). */
  morningShown: string[];
  /** Parties whose "recap ready" notification is already scheduled or sent (O-41). */
  recapNotified: string[];
  /** Sensitive actions waiting for the next morning (ADP-06). */
  vault: VaultItem[];
  /** PREF-05: a country the user chose not to switch to; asked again only for another one. */
  travelDismissed: string | null;
  /** O-10: the 12 h / 24 h format follows the phone until the user picks one by hand. */
  hourCycleFollowsPhone: boolean;
  /** O-12: ask GitHub once a day whether a newer build exists. */
  checkUpdates: boolean;
  /** O-12: the build already announced by a toast, so a newer release is announced once. */
  updateAnnounced: number | null;
  updateCheckedAt: number | null;
  /** O-12: `version` is null for releases named before version names (build number only). */
  latestRelease: { build: number; version?: string | null; url: string } | null;
  /** Last OTA update the person was told about, so "updated" shows once per update (system/OtaNotices). */
  seenOtaUpdateId: string | null;
  /** QOL-23: the last few searches, newest first, on this phone only. */
  recentSearches: string[];
  /** PROF-10: the privacy summary opened once, the first time something went public. */
  privacySummarySeen: boolean;
  /** O-69: what the mixer thinks is in the fridge. */
  barHave: string[];
  /** JOY-05: the sound pack, off until switched on. */
  soundsOn: boolean;
  /** MOT-15: vibrations, on by default, switched separately from sounds. */
  hapticsOn: boolean;
  /** Settings > Look: soft keeps every vibration to one light tap. */
  hapticsSoft: boolean;
  /** Settings > Look: text size multiplier, 1 is the designed size. */
  textScale: number;
  /** QOL-24: "Économie de batterie", on by default: eco mode in Low Power Mode or on a low battery (power/eco.ts). */
  ecoOn: boolean;
  /** QOL-24: "Économie de données": lighter photos sent, the crew's loaded on a tap (photos/saver.tsx). This phone only. */
  dataSaver: boolean;
  /** QOL-24: the theme picked in Settings; "auto" is dark at night and follows the phone by day (theme/choice.ts). */
  themeChoice: ThemeChoice;
  /** AC-12: this install's event chain and the nonces fetched in advance for offline writes. */
  installId: string | null;
  eventSeq: number;
  chainHead: string;
  nonceBook: { nonce: string; expiresAt: number }[];
  /** QOL-27: BAC figures on the lock screen and in notifications; off means time to zero only. */
  lockScreenNumbers: boolean;
  /** HUB-02: the iOS Live Activity of tonight, so a relaunch updates it instead of starting another. */
  liveActivityId: string | null;
  /** SLOP-11: the last variant shown of each recurring line, and for which occasion. */
  copyVariants: Record<string, { index: number; occasion: string; /** The last ones shown, oldest first. */ recent?: number[] }>;
  /** QOL-32: when the logging nudge was last answered. */
  nudgeDismissedAt: number | null;
  /** QOL-30: party reminders muted until this morning time. */
  remindersMutedUntil: number | null;
  /** Nudges to launch a party already started, and the weekend comeback nudge. */
  nudgesOn: boolean;
  /** The curve was zoomed once: its hint has done its job. */
  zoomKnown: boolean;
  /** The dare of the night already done: `partyId:night`. */
  dareDone: string | null;
  /** The reminder an hour before a party I go to; follows the "partySoon" switch of the notification settings. */
  partyReminderOn: boolean;
  /** "Rappel quand t'es de sortie": background location, off until switched on (location/outing.ts). */
  outingNudgeOn: boolean;
  /** "Me détecter avec mon crew": a coarse position to the server at night, off until switched on. */
  crewDetectOn: boolean;
  /** "Alerte si je conduis après avoir bu": null follows the "Always" location permission (location/driving.ts). */
  driveAlertOn: boolean | null;
  /** "Je suis passager": no driving warning until then. */
  drivePassengerUntil: number | null;
  /** The last driving warning: at most one every 20 min. */
  driveAlertedAt: number | null;
  /** A driving warning raised while the app is open: the root layout opens the screen. */
  driveWarningAt: number | null;
  /** How this person answers the "go out?" nudges, as the server learnt it (outing.ts on both sides). */
  outingHabit: { stayMinutes: number; maxPerNight: number; pausedUntil: number | null } | null;
  /** Parties whose live screen I opened, so the "it has started" nudge stays quiet. */
  launchedParties: string[];
  /** Time of the peak warning already scheduled tonight: one per night. */
  peakWarnedAt: number | null;
  /** The same for the warning before the personal limit, kept until the night is over. */
  limitWarnedAt: number | null;
  waterReminder: WaterReminder;
  /** The extra night notifications switched on in Settings (food, pace, ride home, morning after). */
  nightNudges: { food: boolean; pace: boolean; ride: boolean; morning: boolean };
  /** When each extra night notification was scheduled tonight: one of each per night. */
  nightNudgesAt: Record<string, number>;
  /** PREF-02: first day of the week picked in Settings (0 = Sunday); null follows the phone. */
  weekStartOverride: number | null;
  /** PREF-05: the time zone seen at the last launch, to notice a trip even inside one country. */
  lastTimeZone: string | null;
  /** PREF-05: a time zone the user chose not to act on; asked again only for another one. */
  travelZoneDismissed: string | null;
  /** QOL-21: birthdays already scheduled on this phone, as "userId:date". */
  birthdayNotified: string[];
  /** The crew last picked in a switcher: screens open on it (server/defaultCrew.ts). */
  lastCrewId: string | null;
  /** QOL-02: "userId:time zone" last sent to the server, so it is sent again only on a change. */
  clockSent: string | null;
  /** O-85: what was eaten each evening, by night key; new drinks of that night start from it. */
  foodByNight: Record<string, FoodLevel>;
  /** N-28: someone to call or text from the SOS screen. Kept on this phone only. */
  emergencyContact: { name: string; phone: string } | null;
  // My drinks row on the party screen: kept on this phone only, never sent.
  /** Drink id to the bar I was checked in at when I logged it, so the row knows what I order where. */
  drinkVenues: Record<string, string>;
  /** Drinks taken off the row by a long press, by their row key. */
  hiddenRowDrinks: string[];
  /** O-21: the photo of a saved drink, by its id: a file name in the app's folder (drinks/drinkPhotos.ts). */
  customDrinkPhotos: Record<string, string>;
  /**
   * ADP-05: how this person spells drinks, learnt from the guesses they picked ("zubrikov" to the
   * Żubrówka id). Kept on this phone only; the next time the word is read exactly.
   */
  learnedSpellings: Record<string, string>;
  // First run (O-01 to O-05): the arrival flow, then the first days after it.
  /** The arrival step reached and the choices made so far: a closed app reopens there. */
  onboarding: OnboardingDraft | null;
  /** When the arrival flow was finished, with or without the health consent. */
  onboardedAt: number | null;
  /** O-04: my profile photo, a small JPEG as a data address; the server has it too once there is an account. */
  profilePhoto: string | null;
  /** PROF-02: my crews and friends see it. Photos from before this choice existed stay mine until I say yes. */
  photoShown: boolean;
  /** The one-time "show it?" card of the crew page was answered. */
  photoAsked: boolean;
  /** PROF-01: visibility choices made without network, sent at the next catch-up. */
  pendingAudiences: Partial<Record<VisibilityKey, Audience>>;
  /** Cards of the first days on the Party screen, and what they wait for. */
  firstRun: FirstRun;
}

/** In the app: past the age gate, and through the arrival flow (older installs have a profile instead). */
export function isOnboarded(state: Pick<AppState, "ageConfirmedAt" | "profile" | "onboardedAt" | "onboarding">): boolean {
  // A saved profile is only a legacy-completion marker when no onboarding draft is active.
  // Saving the profile midway through onboarding must not unlock every app route.
  if (state.onboardedAt !== null) return true;
  return state.onboarding === null && state.profile !== null;
}

const storage = guardedStorage<Omit<AppState, "hydrated" | "loadFailed">>(AsyncStorage);

/** Waits before reading a disk that refused again. All of them fit before the launch goes on without it. */
const READ_AGAIN_MS = [300, 1_000, 3_000];
let failedReads = 0;

export const useAppStore = create<AppState>()(
  persist(
    (): AppState => ({
      hydrated: false,
      loadFailed: false,
      ageConfirmedAt: null,
      profile: null,
      preferences: deviceDefaults(),
      drinks: [],
      water: [],
      customDrinks: [],
      manualLevel: null,
      levelState: null,
      outbox: [],
      syncCursor: null,
      healthWithdrawnAt: null,
      uploadedToServerAt: null,
      accountUserId: null,
      morningShown: [],
      recapNotified: [],
      vault: [],
      travelDismissed: null,
      hourCycleFollowsPhone: true,
      checkUpdates: true,
      updateAnnounced: null,
      updateCheckedAt: null,
      latestRelease: null,
      seenOtaUpdateId: null,
      recentSearches: [],
      privacySummarySeen: false,
      barHave: [],
      soundsOn: false,
      hapticsOn: true,
      hapticsSoft: false,
      textScale: 1,
      ecoOn: true,
      dataSaver: false,
      themeChoice: "auto",
      copyVariants: {},
      lockScreenNumbers: false,
      liveActivityId: null,
      installId: null,
      eventSeq: 0,
      chainHead: "",
      nonceBook: [],
      nudgeDismissedAt: null,
      remindersMutedUntil: null,
      nudgesOn: true,
      partyReminderOn: true,
      zoomKnown: false,
      dareDone: null,
      outingNudgeOn: false,
      crewDetectOn: false,
      driveAlertOn: null,
      drivePassengerUntil: null,
      driveAlertedAt: null,
      driveWarningAt: null,
      outingHabit: null,
      launchedParties: [],
      peakWarnedAt: null,
      limitWarnedAt: null,
      waterReminder: { pendingAt: null, shownAt: null },
      nightNudges: { food: true, pace: true, ride: true, morning: true },
      nightNudgesAt: {},
      weekStartOverride: null,
      lastTimeZone: null,
      travelZoneDismissed: null,
      birthdayNotified: [],
      lastCrewId: null,
      clockSent: null,
      foodByNight: {},
      emergencyContact: null,
      drinkVenues: {},
      hiddenRowDrinks: [],
      customDrinkPhotos: {},
      learnedSpellings: {},
      onboarding: null,
      onboardedAt: null,
      profilePhoto: null,
      photoShown: false,
      photoAsked: false,
      pendingAudiences: {},
      firstRun: { active: false, dismissed: [], invitedAt: null, playedAt: null },
    }),
    {
      name: "crew-app-v1",
      storage,
      partialize: ({ hydrated: _hydrated, loadFailed: _loadFailed, ...rest }) => rest,
      // Settings added in a later version get their default instead of undefined.
      merge: (persisted, current) => {
        if (!persisted) return current;
        const stored = persisted as Partial<AppState>;
        return withEarlyWrites({ ...current, ...stored, outbox: stored.outbox ?? [], preferences: { ...current.preferences, ...stored.preferences } }, current.outbox);
      },
      onRehydrateStorage: () => (state) => onStoreRead(state),
    },
  ),
);

function readAgain(): void {
  void useAppStore.persist.rehydrate();
}

/** `saved` is undefined when the disk could not be read. */
function onStoreRead(saved: AppState | undefined): void {
  if (saved) storage.open();
  else {
    const wait = READ_AGAIN_MS[failedReads];
    failedReads += 1;
    if (wait !== undefined) {
      setTimeout(readAgain, wait);
      return;
    }
    if (failedReads === READ_AGAIN_MS.length + 1) {
      const subscription = RNAppState.addEventListener("change", (status) => {
        if (useAppStore.persist.hasHydrated()) subscription.remove();
        else if (status === "active") readAgain();
      });
    }
  }
  // A reinstall finds an empty store, and a disk that cannot be read leaves one: the copy kept in the
  // Keychain fills it before anything is shown, so the person lands where they were (system/keptCopy.ts).
  void withDeadline("keychain", keptCopyFor(saved ?? useAppStore.getState(), saved !== undefined), null)
    .then((kept) => useAppStore.setState({ ...(kept ?? {}), hydrated: true, loadFailed: saved === undefined }))
    .catch(() => useAppStore.setState({ hydrated: true, loadFailed: saved === undefined }))
    .finally(followPhoneHourCycle);
}

/** A headless launch starts with an empty store: resolves once what was saved is in it. */
export async function whenHydrated(): Promise<void> {
  if (useAppStore.getState().hydrated) return;
  await new Promise<void>((resolve) => {
    const stop = useAppStore.subscribe((state) => {
      if (!state.hydrated) return;
      stop();
      resolve();
    });
  });
}

/**
 * A v4 UUID. A browser on plain http (a LAN preview) has no crypto.randomUUID, only getRandomValues,
 * so the web falls back to building one from random bytes.
 */
export const newId = (): string => {
  const web = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (bytes: Uint8Array) => Uint8Array } }).crypto;
  if (Platform.OS !== "web" || web?.randomUUID) return randomUUID();
  const bytes = web!.getRandomValues!(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** O-10: the phone's current 12 h / 24 h setting, read again whenever the app comes back. */
export function followPhoneHourCycle(): void {
  const state = useAppStore.getState();
  if (!state.hourCycleFollowsPhone) return;
  const phone = deviceDefaults().hourCycle;
  // This phone's clock is a local matter: other devices keep following their own.
  if (phone !== state.preferences.hourCycle) useAppStore.setState({ preferences: { ...state.preferences, hourCycle: phone } });
}

// Optimistic reducers: each mutation is applied at once and can be reverted if the server refuses it.

export function applyMutation(mutation: Mutation): void {
  useAppStore.setState((state) => reduceMutation(state, mutation));
}

export function revertMutation(mutation: Mutation): void {
  switch (mutation.kind) {
    case "drink.add":
      return applyMutation({ kind: "drink.remove", drink: mutation.drink });
    case "drink.edit":
      return applyMutation({ kind: "drink.edit", drink: { ...mutation.previous, sync: "saved" }, previous: mutation.previous });
    case "drink.remove":
      return applyMutation({ kind: "drink.add", drink: { ...mutation.drink, sync: "saved" } });
    case "water.add":
      return applyMutation({ kind: "water.remove", water: mutation.water });
    case "water.remove":
      return applyMutation({ kind: "water.add", water: { ...mutation.water, sync: "saved" } });
    case "profile.set":
      useAppStore.setState({ profile: mutation.previous });
      return;
    case "preferences.set":
      return applyMutation({ kind: "preferences.set", patch: mutation.previous, previous: {} });
    case "uiLevel.set":
      return applyMutation({ kind: "uiLevel.set", manual: mutation.previous, previous: null });
    case "customDrink.set":
      if (mutation.previous) return applyMutation({ kind: "customDrink.set", drink: mutation.previous, previous: null });
      return applyMutation({ kind: "customDrink.remove", drink: mutation.drink });
    case "customDrink.remove":
      return applyMutation({ kind: "customDrink.set", drink: mutation.drink, previous: null });
  }
}

export function setSyncState(mutation: Mutation, sync: SyncState): void {
  useAppStore.setState((state) => {
    if (mutation.kind === "drink.add" || mutation.kind === "drink.edit") {
      return { drinks: state.drinks.map((d) => (d.id === mutation.drink.id ? { ...d, sync } : d)) };
    }
    if (mutation.kind === "water.add") {
      return { water: state.water.map((w) => (w.id === mutation.water.id ? { ...w, sync } : w)) };
    }
    return {};
  });
}

export function buildDrink(preset: DrinkPreset, consumedAt: number, food: FoodLevel): DrinkEntry {
  return {
    id: newId(),
    presetId: preset.id,
    kind: preset.kind,
    volumeMl: preset.volumeMl,
    abv: preset.abv,
    consumedAt,
    loggedAt: Date.now(),
    withFood: food !== "none",
    food,
    ...(preset.name ? { name: preset.name } : {}),
    sync: "pending",
  };
}

export function buildWater(at: number): WaterEntry {
  return { id: newId(), at, sync: "pending" };
}

/** What belongs to the phone, not to the person: it stays when the account changes. */
export const OF_THE_PHONE = [
  "hydrated",
  "loadFailed",
  "checkUpdates",
  "updateAnnounced",
  "updateCheckedAt",
  "latestRelease",
  "seenOtaUpdateId",
  "soundsOn",
  "hapticsOn",
  "hapticsSoft",
  "textScale",
  "ecoOn",
  "dataSaver",
  "themeChoice",
  "copyVariants",
  "weekStartOverride",
  "lastTimeZone",
  "travelZoneDismissed",
] as const satisfies readonly (keyof AppState)[];

/**
 * O-13: nothing of one account shows, rings or is sent under another one on the same phone. A new field is
 * the person's until it is listed above. `leaving`: nobody takes over, so the phone goes back to the welcome.
 */
export function clearAccountHistory(leaving: boolean): void {
  const state = useAppStore.getState();
  const kept = Object.fromEntries(OF_THE_PHONE.map((key) => [key, state[key]])) as Partial<AppState>;
  const place = leaving ? {} : { onboardedAt: state.onboardedAt, onboarding: state.onboarding, ageConfirmedAt: state.ageConfirmedAt };
  useAppStore.setState({ ...useAppStore.getInitialState(), preferences: deviceDefaults(), ...kept, ...place });
}
