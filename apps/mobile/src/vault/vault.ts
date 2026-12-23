import { BacSimulation, distributionVolume, estimateBac, isVaultLocked, UI_LEVEL_ENTRY } from "@crew/bac";
import { nightKey } from "@crew/units";
import type { NewExpense } from "@/server/moneyData";
import { newId, useAppStore } from "@/state/store";

/**
 * ADP-06, the next-morning vault. From UI level 2 (0.8 g/L of blood, research/bac.md §2.5)
 * the actions below are not run: they wait, and the next day the app asks once more.
 */
export const VAULT_FROM_G_PER_L = UI_LEVEL_ENTRY[2];
const HOUR_MS = 3_600_000;

export type VaultItem =
  | { id: string; at: number; night: string; kind: "leaveCrew"; crewId: string; crewName: string }
  | { id: string; at: number; night: string; kind: "deleteAccount" }
  | { id: string; at: number; night: string; kind: "deleteCrew"; crewId: string; crewName: string }
  /** Photos picked for the album, held on this phone until the morning. */
  | { id: string; at: number; night: string; kind: "albumPost"; partyId: string; photoIds: string[] }
  /** Erasing the drink history (the health-data withdrawal). */
  | { id: string; at: number; night: string; kind: "deleteHistory" }
  | {
      id: string;
      at: number;
      night: string;
      kind: "bigExpense";
      poolId: string;
      expense: NewExpense;
      /** The receipt photo waits with it. On the web `data` is the photo itself: there is no file to read back. */
      receipt?: { uri: string; data?: string };
    };

type NewItem = VaultItem extends infer T ? (T extends VaultItem ? Omit<T, "id" | "at" | "night"> : never) : never;

function night(at: number): string {
  const { dayBoundaryHour } = useAppStore.getState().preferences;
  return nightKey(at, -new Date(at).getTimezoneOffset(), dayBoundaryHour);
}

export function vaultClosed(now = Date.now()): boolean {
  const { profile, drinks, levelState, manualLevel } = useAppStore.getState();
  if ((levelState?.level ?? 0) >= 2 || (manualLevel ?? 0) >= 2) return true;
  if (!profile) return false;
  const intakes = drinks
    .filter((d) => d.abv > 0)
    .map((d) => ({ id: d.id, volumeMl: d.volumeMl, abv: d.abv, consumedAt: d.consumedAt, withFood: d.withFood, ...(d.food ? { food: d.food } : {}) }));
  // The projected peak of the next hour counts too: a drink just swallowed locks the vault already.
  const bac = estimateBac(intakes, profile, now).bac;
  let peak = bac;
  for (const point of new BacSimulation(intakes, distributionVolume(profile), now).sample(now, now + HOUR_MS, 60_000)) peak = Math.max(peak, point.bac);
  return isVaultLocked(bac, peak);
}

/** The same decision tapped again. Two expenses or two album posts are never the same one. */
function sameAction(a: NewItem, b: NewItem): boolean {
  if (a.kind === "leaveCrew" || a.kind === "deleteCrew") return a.kind === b.kind && a.crewId === b.crewId;
  return a.kind === b.kind && (a.kind === "deleteAccount" || a.kind === "deleteHistory");
}

/** Runs `action` now, or puts it in the vault and returns false. Tapped three times, it is asked once. */
export function guarded(item: NewItem, action: () => void): boolean {
  const now = Date.now();
  if (!vaultClosed(now)) {
    action();
    return true;
  }
  const entry = { ...item, id: newId(), at: now, night: night(now) } as VaultItem;
  useAppStore.setState((state) => ({ vault: [...state.vault.filter((other) => !sameAction(other, item)), entry] }));
  return false;
}

/** Items that may be confirmed now: from an earlier night, with the vault open. */
export function dueVaultItems(now = Date.now()): VaultItem[] {
  const { vault } = useAppStore.getState();
  if (!vault.length || vaultClosed(now)) return [];
  const tonight = night(now);
  return vault.filter((item) => item.night !== tonight);
}

export function dropVaultItem(id: string): void {
  useAppStore.setState((state) => ({ vault: state.vault.filter((item) => item.id !== id) }));
}
