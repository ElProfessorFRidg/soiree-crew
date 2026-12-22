import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mutation } from "@/sync/types";

const native = vi.hoisted(() => {
  let n = 0;
  return { disk: new Map<string, string>(), uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}` };
});
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => native.disk.get(key) ?? null,
    setItem: async (key: string, value: string) => void native.disk.set(key, value),
    removeItem: async (key: string) => void native.disk.delete(key),
  },
}));
vi.mock("expo-crypto", () => ({ randomUUID: native.uuid }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", regionCode: "FR" }], getCalendars: () => [{ uses24hourClock: true }] }));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: "a",
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "b",
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

const quiet = vi.hoisted(() => () => Promise.resolve());
vi.mock("@/motion/haptics", () => ({ haptic: {} }));
vi.mock("../../modules/crew-activity-tokens", () => ({ endPushActivity: quiet }));
vi.mock("@/games/crewCards", () => ({ useCrewCards: { setState: () => undefined } }));
vi.mock("@/photos/uploads", () => ({ dropForeignUploads: () => undefined }));
vi.mock("./pendingInvite", () => ({ usePendingInvite: { setState: () => undefined } }));
vi.mock("@/party/alerts", () => ({ onPartyAlert: () => undefined }));
vi.mock("@/party/cheers", () => ({ onCheers: () => undefined }));
vi.mock("@/money/budgetAlert", () => ({ checkBudget: quiet }));
vi.mock("@/ui/Toast", () => ({ showToast: () => undefined }));
vi.mock("@/chat/backup", () => ({ backupIfDue: quiet }));
vi.mock("@/chat/engine", () => ({ onChatHint: () => undefined, onTyping: () => undefined, startChat: quiet }));
vi.mock("@/notify/inbox", () => ({ clearInbox: () => undefined, refreshInbox: quiet }));
vi.mock("@/notify/push", () => ({ forgetPush: () => undefined, onNotificationHint: quiet, registerForPush: quiet }));
vi.mock("./socialData", () => ({ clearInvitations: () => undefined, pulseFeed: () => undefined, refreshInvitations: quiet }));
vi.mock("./crewData", () => ({ refreshCrews: quiet, refreshLiveParty: quiet, refreshParties: quiet, useCrewData: { getState: () => ({ crews: [] }), setState: () => undefined } }));
const refreshSos = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./radarData", () => ({ refreshRadar: quiet, refreshSos, useRadar: { setState: () => undefined } }));
vi.mock("./sosAlert", () => ({ closeSosAlert: () => undefined }));

const server = vi.hoisted(() => ({ received: [] as { kind: string }[], preferences: null as object | null, profile: null as object | null }));
vi.mock("./api", () => ({
  ApiError: class extends Error {},
  api: async (path: string, options: { body?: { mutations: { key: string; mutation: { kind: string } }[] } } = {}) => {
    if (path === "/v1/mutations") {
      const [item] = options.body!.mutations;
      server.received.push(item!.mutation);
      return { results: [{ key: item!.key, status: "accepted" }] };
    }
    if (path.startsWith("/v1/sync")) return { serverTime: 100, drinks: [], water: [], customDrinks: [], preferences: server.preferences, profile: server.profile };
    return { nonces: [] };
  },
}));

import { defaultPreset } from "@/drinks/presets";
import { draftFromProfile, saveProfile } from "@/profile/saveProfile";
import { buildDrink, useAppStore } from "@/state/store";
import { submit } from "@/sync/engine";
import { connect, wipePreviousAccount } from "./connection";
import { useSession, type ServerSession } from "./session";

const sockets: { onopen?: () => void; onclose?: () => void; close: () => void }[] = [];
class FakeSocket {
  close = () => undefined;
  constructor() {
    sockets.push(this);
  }
}
const account = (userId: string): ServerSession => ({ url: "https://crew.example", token: userId, userId, username: userId, displayName: userId });
const signIn = (userId: string) => {
  const session = account(userId);
  useSession.setState({ ready: true, known: true, session });
  connect(session);
};
const pint = (): Mutation & { kind: "drink.add" } => ({ kind: "drink.add", drink: buildDrink(defaultPreset("metric"), Date.now(), "none") });
const kinds = () => server.received.map((m) => m.kind);
const settle = () => vi.advanceTimersByTimeAsync(50);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  Object.assign(server, { received: [], preferences: null, profile: null });
  refreshSos.mockClear();
  sockets.length = 0;
  await settle();
  useSession.setState({ ready: true, known: true, session: null });
  useAppStore.setState({ ...useAppStore.getInitialState(), hydrated: true });
  connect(null);
});
afterEach(() => {
  connect(null);
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a Keychain that answers late", () => {
  it("keeps the account's queue whole until the session is there, then sends it", async () => {
    useSession.setState({ known: false });
    useAppStore.setState({ accountUserId: "me", uploadedToServerAt: 1, syncCursor: 1 });
    connect(null);
    const drink = pint();
    submit(drink);
    await settle();
    expect(useAppStore.getState().outbox).toHaveLength(1);
    expect(useAppStore.getState().drinks[0]?.sync).toBe("pending");

    signIn("me");
    await settle();
    expect(kinds()).toEqual(["drink.add"]);
    expect(useAppStore.getState().outbox).toEqual([]);
    expect(useAppStore.getState().drinks[0]?.sync).toBe("saved");
  });
});

describe("a guest", () => {
  it("saves on the phone alone, and brings it all to the account made later", async () => {
    submit(pint());
    await settle();
    expect(useAppStore.getState().drinks[0]?.sync).toBe("saved");
    expect(server.received).toEqual([]);
    signIn("me");
    await settle();
    expect(kinds()).toEqual(["drink.add", "preferences.set"]);
  });

  it("is a guest again after signing out, whatever the order of the two steps", async () => {
    signIn("me");
    await settle();
    useSession.setState({ session: null });
    connect(null);
    wipePreviousAccount(null);
    submit(pint());
    await settle();
    expect(useAppStore.getState().drinks[0]?.sync).toBe("saved");
  });
});

describe("signing in to an account that exists", () => {
  it("keeps the account's settings and body profile", async () => {
    server.preferences = { ...useAppStore.getState().preferences, driverCategory: "novice", legalCountry: "BE" };
    server.profile = { weightKg: 85, bodyModel: "male", declaredBody: "male", healthConsentAt: 1 };
    signIn("me");
    await settle();
    expect(server.received).toEqual([]);
    expect(useAppStore.getState()).toMatchObject({ preferences: { driverCategory: "novice", legalCountry: "BE" }, profile: { weightKg: 85 } });
  });

  it("keeps the account's body profile when the default one is confirmed before the first sync answers", async () => {
    server.profile = { weightKg: 85, bodyModel: "male", declaredBody: "male", healthConsentAt: 1 };
    signIn("me");
    saveProfile(draftFromProfile(null), 1, false);
    await settle();
    expect(kinds()).not.toContain("profile.set");
    expect(useAppStore.getState().profile?.weightKg).toBe(85);
  });

  it("sends the default body profile when the account has none", async () => {
    signIn("me");
    saveProfile(draftFromProfile(null), 1, false);
    await settle();
    expect(server.received).toContainEqual(expect.objectContaining({ kind: "profile.set", profile: expect.objectContaining({ weightKg: 70 }) as unknown }));
  });

  it("does not hand one person's settings to the next account on the phone", async () => {
    signIn("ana");
    await settle();
    useAppStore.setState((s) => ({ preferences: { ...s.preferences, driverCategory: "novice", personalLimit: 0.4 } }));
    server.received = [];
    signIn("bob");
    await settle();
    expect(server.received).toMatchObject([{ kind: "preferences.set", patch: { driverCategory: "standard", personalLimit: null } }]);
  });
});

describe("the live socket", () => {
  it("catches up on missed hints when it comes back, not on the first opening", async () => {
    signIn("me");
    await settle();
    refreshSos.mockClear();
    sockets[0]!.onopen!();
    await settle();
    expect(refreshSos).not.toHaveBeenCalled();

    sockets[0]!.onclose!();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sockets).toHaveLength(2);
    sockets[1]!.onopen!();
    await settle();
    expect(refreshSos).toHaveBeenCalledTimes(1);
  });
});
