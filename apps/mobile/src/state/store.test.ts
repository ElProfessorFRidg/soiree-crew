import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DrinkEntry } from "@/sync/types";

const phone = vi.hoisted(() => ({
  disk: new Map<string, string>(),
  diskBroken: false,
  keychain: new Map<string, string>(),
  keychainLocked: false,
  comeBack: [] as ((status: string) => void)[],
}));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: {
    addEventListener: (_event: string, listener: (status: string) => void) => {
      phone.comeBack.push(listener);
      return { remove: () => void phone.comeBack.splice(phone.comeBack.indexOf(listener), 1) };
    },
  },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => {
      if (phone.diskBroken) throw new Error("disk I/O error");
      return phone.disk.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => void phone.disk.set(key, value),
    removeItem: async (key: string) => void phone.disk.delete(key),
  },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", regionCode: "FR" }], getCalendars: () => [{ uses24hourClock: true }] }));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "b",
  getItemAsync: async (key: string) => {
    if (phone.keychainLocked) throw new Error("locked");
    return phone.keychain.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => void phone.keychain.set(key, value),
  deleteItemAsync: async (key: string) => void phone.keychain.delete(key),
}));

const drink = (id: string): DrinkEntry => ({ id, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: Date.now(), loggedAt: Date.now(), withFood: false, sync: "saved" });
const profile = { weightKg: 85, bodyModel: "male", declaredBody: "male", healthConsentAt: 1 };
const saved = () => JSON.stringify({ state: { ageConfirmedAt: 1, onboardedAt: 1, profile, soundsOn: true, drinks: [drink("a"), drink("b")] }, version: 0 });

/** The app starts: a fresh store reads the phone. */
async function launch() {
  vi.resetModules();
  const { useAppStore } = await import("./store");
  const { watchKeptCopy } = await import("@/system/keptCopy");
  watchKeptCopy(useAppStore);
  return useAppStore;
}

beforeEach(() => {
  vi.useFakeTimers();
  phone.disk.clear();
  phone.keychain.clear();
  phone.comeBack = [];
  phone.diskBroken = false;
  phone.keychainLocked = false;
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("the store at launch", () => {
  it("starts empty on a new phone and saves from then on", async () => {
    const store = await launch();
    await vi.advanceTimersByTimeAsync(10);
    expect(store.getState()).toMatchObject({ hydrated: true, loadFailed: false, profile: null });
    store.setState({ soundsOn: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(JSON.parse(phone.disk.get("crew-app-v1")!)).toMatchObject({ state: { soundsOn: true }, version: 0 });
  });

  it("reads back what was saved", async () => {
    phone.disk.set("crew-app-v1", saved());
    const store = await launch();
    await vi.advanceTimersByTimeAsync(10);
    expect(store.getState()).toMatchObject({ hydrated: true, loadFailed: false, soundsOn: true, profile: { weightKg: 85 } });
  });

  it("tries again before going on without a disk that refuses once", async () => {
    phone.disk.set("crew-app-v1", saved());
    phone.diskBroken = true;
    const store = await launch();
    await vi.advanceTimersByTimeAsync(10);
    expect(store.getState().hydrated).toBe(false);
    phone.diskBroken = false;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(store.getState()).toMatchObject({ hydrated: true, loadFailed: false, profile: { weightKg: 85 } });
  });
});

describe("a disk that cannot be read", () => {
  it("is left as it is, and the copy in the Keychain stands in", async () => {
    const before = saved();
    phone.disk.set("crew-app-v1", before);
    phone.keychain.set("crew.kept.v1", JSON.stringify({ v: 1, savedAt: 1, ageConfirmedAt: 1, profile, preferences: {}, customDrinks: [], drinks: [drink("a")], water: [] }));
    phone.diskBroken = true;
    const store = await launch();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(store.getState()).toMatchObject({ hydrated: true, loadFailed: true, profile: { weightKg: 85 } });
    store.setState({ soundsOn: false });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(phone.disk.get("crew-app-v1")).toBe(before);
  });

  it("gives everything back once it answers, with what was logged meanwhile on top", async () => {
    phone.disk.set("crew-app-v1", saved());
    phone.diskBroken = true;
    const store = await launch();
    await vi.advanceTimersByTimeAsync(5_000);
    const added = { kind: "drink.add" as const, drink: drink("c") };
    store.setState((s) => ({ drinks: [...s.drinks, added.drink], outbox: [{ id: "k", mutation: added, createdAt: 1, attempts: 0 }] }));

    phone.diskBroken = false;
    phone.comeBack.forEach((listener) => listener("active"));
    await vi.advanceTimersByTimeAsync(10);
    expect(store.getState()).toMatchObject({ loadFailed: false, soundsOn: true, onboardedAt: 1 });
    expect(store.getState().drinks.map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect((JSON.parse(phone.disk.get("crew-app-v1")!) as { state: { drinks: DrinkEntry[] } }).state.drinks).toHaveLength(3);
  });

  it("does not erase the copy in the Keychain when that one refuses too", async () => {
    phone.disk.set("crew-app-v1", saved());
    phone.diskBroken = true;
    phone.keychain.set("crew.kept.v1", "kept");
    phone.keychainLocked = true;
    const store = await launch();
    await vi.advanceTimersByTimeAsync(5_000);
    store.setState((s) => ({ preferences: { ...s.preferences } }));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(phone.keychain.get("crew.kept.v1")).toBe("kept");
  });
});
