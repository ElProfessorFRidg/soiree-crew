import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => {
  let n = 0;
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  return { uuid: () => `id-${++n}`, files: new Map<string, string>() };
});
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("expo-crypto", () => ({ randomUUID: native.uuid }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", regionCode: "FR" }], getCalendars: () => [{ uses24hourClock: true }] }));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: "a",
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "b",
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
vi.mock("expo-file-system", () => ({
  File: class {
    constructor(private readonly uri: string) {}
    base64 = async () => native.files.get(this.uri)!;
    delete = () => void native.files.delete(this.uri);
  },
}));
const server = vi.hoisted(() => ({ addExpense: vi.fn(async (..._args: unknown[]) => undefined), uploadReceipt: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock("@/server/moneyData", () => server);

import { useAppStore } from "@/state/store";
import { sendBigExpense } from "./bigExpense";
import { guarded, type VaultItem } from "./vault";

const never = () => {
  throw new Error("the vault is closed");
};
const kinds = () => useAppStore.getState().vault.map((item) => item.kind);
const expense = { payerId: "lea", amount: 6_000, currency: "EUR", description: "Magnum", split: { kind: "equal" as const, members: ["lea", "tom"] } };

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState({ vault: [], manualLevel: 3 });
});

describe("what waits for the morning (ADP-06)", () => {
  it("asks once for the same decision, however many taps", () => {
    for (let i = 0; i < 3; i++) guarded({ kind: "leaveCrew", crewId: "a", crewName: "Lycée" }, never);
    for (let i = 0; i < 2; i++) guarded({ kind: "deleteAccount" }, never);
    guarded({ kind: "leaveCrew", crewId: "b", crewName: "Coloc" }, never);
    guarded({ kind: "deleteCrew", crewId: "b", crewName: "Coloc" }, never);
    expect(kinds()).toEqual(["leaveCrew", "deleteAccount", "leaveCrew", "deleteCrew"]);
  });

  it("keeps two expenses that look the same: both were paid", () => {
    for (let i = 0; i < 2; i++) guarded({ kind: "bigExpense", poolId: "p", expense }, never);
    expect(kinds()).toEqual(["bigExpense", "bigExpense"]);
  });

  it("sends the receipt photo with the expense, then frees it", async () => {
    native.files.set("file:///receipt.jpg", "/9j/4AAQ");
    guarded({ kind: "bigExpense", poolId: "p", expense, receipt: { uri: "file:///receipt.jpg" } }, never);
    const item = useAppStore.getState().vault[0] as Extract<VaultItem, { kind: "bigExpense" }>;
    expect(await sendBigExpense(item)).toBe(true);
    expect(server.addExpense).toHaveBeenCalledWith("p", item.id, expense);
    expect(server.uploadReceipt).toHaveBeenCalledWith("p", item.id, "/9j/4AAQ");
    expect(native.files.size).toBe(0);
  });

  it("keeps the expense when only the receipt fails", async () => {
    server.uploadReceipt.mockRejectedValueOnce(new Error("offline"));
    native.files.set("file:///r.jpg", "/9j/");
    expect(await sendBigExpense({ id: "x", at: 0, night: "2026-12-20", kind: "bigExpense", poolId: "p", expense, receipt: { uri: "file:///r.jpg" } })).toBe(false);
    expect(server.addExpense).toHaveBeenCalledOnce();
  });
});
