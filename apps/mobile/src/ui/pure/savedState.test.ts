import { describe, expect, it } from "vitest";
import { guardedStorage } from "../../state/guardedStorage";
import { withEarlyWrites } from "../../state/mutations";
import { writeRoute } from "../../sync/route";
import type { DrinkEntry, Mutation, PendingMutation } from "../../sync/types";

const KEY = "crew-app-v1";
const SAVED = JSON.stringify({ state: { drinks: ["pint"] }, version: 0 });

function disk(initial: Record<string, string>) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    broken: false,
    async getItem(name: string) {
      if (this.broken) throw new Error("disk I/O error");
      return items.get(name) ?? null;
    },
    async setItem(name: string, value: string) {
      items.set(name, value);
    },
    async removeItem(name: string) {
      items.delete(name);
    },
  };
}

describe("the saved state while it loads", () => {
  it("is never written over by a store that failed to load", async () => {
    const phone = disk({ [KEY]: SAVED });
    phone.broken = true;
    const storage = guardedStorage<{ drinks: string[] }>(phone);
    await expect(Promise.resolve(storage.getItem(KEY))).rejects.toThrow("disk I/O error");
    await storage.setItem(KEY, { state: { drinks: [] }, version: 0 });
    expect(phone.items.get(KEY)).toBe(SAVED);
  });

  it("is read and written in the same format as before", async () => {
    const phone = disk({ [KEY]: SAVED });
    const storage = guardedStorage<{ drinks: string[] }>(phone);
    expect(await storage.getItem(KEY)).toEqual({ state: { drinks: ["pint"] }, version: 0 });
    storage.open();
    await storage.setItem(KEY, { state: { drinks: ["pint", "shot"] }, version: 0 });
    expect(phone.items.get(KEY)).toBe(JSON.stringify({ state: { drinks: ["pint", "shot"] }, version: 0 }));
  });

  it("keeps a text cut short aside instead of losing it", async () => {
    const cut = SAVED.slice(0, 20);
    const phone = disk({ [KEY]: cut });
    expect(await guardedStorage(phone).getItem(KEY)).toBeNull();
    expect(phone.items.get(`${KEY}.unreadable`)).toBe(cut);
  });
});

describe("writes made before the saved state is read", () => {
  const drink = (id: string, volumeMl = 500): DrinkEntry => ({ id, presetId: "m-pint", kind: "pint", volumeMl, abv: 0.05, consumedAt: 1, loggedAt: 1, withFood: false, sync: "pending" });
  const pending = (id: string, mutation: Mutation): PendingMutation => ({ id, mutation, createdAt: 1, attempts: 0 });
  type Saved = Parameters<typeof withEarlyWrites>[0];
  const saved = (patch: Partial<Saved>): Saved => ({ drinks: [], water: [], profile: null, preferences: {} as Saved["preferences"], manualLevel: null, customDrinks: [], outbox: [], ...patch });

  it("go on top of it and join its queue, in order", () => {
    const waiting = pending("k0", { kind: "drink.add", drink: drink("last-night") });
    const state = withEarlyWrites(saved({ drinks: [drink("last-night"), drink("typo")], outbox: [waiting] }), [
      pending("k1", { kind: "drink.add", drink: drink("tonight") }),
      pending("k2", { kind: "drink.edit", drink: drink("tonight", 250), previous: drink("tonight") }),
      pending("k3", { kind: "drink.remove", drink: drink("typo") }),
    ]);
    expect(state.drinks.map((d) => [d.id, d.volumeMl])).toEqual([["last-night", 500], ["tonight", 250]]);
    expect(state.outbox.map((item) => item.id)).toEqual(["k0", "k1", "k2", "k3"]);
  });

  it("are not queued twice", () => {
    const waiting = pending("k0", { kind: "drink.add", drink: drink("a") });
    expect(withEarlyWrites(saved({ outbox: [waiting] }), [waiting]).outbox).toHaveLength(1);
  });
});

describe("where writes go", () => {
  const store = (accountUserId: string | null, loadFailed = false) => ({ accountUserId, loadFailed });

  it("keeps a real guest working on the phone alone", () => {
    expect(writeRoute(false, store(null))).toBe("phone");
  });

  it("sends to the server when signed in", () => {
    expect(writeRoute(true, store(null))).toBe("server");
    expect(writeRoute(true, store("me"))).toBe("server");
  });

  it("waits when the history has an owner but its session was not read", () => {
    expect(writeRoute(false, store("me"))).toBe("wait");
  });

  it("waits when the saved state, and so its owner, could not be read", () => {
    expect(writeRoute(false, store(null, true))).toBe("wait");
  });
});
