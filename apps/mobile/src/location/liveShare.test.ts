import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
const held = vi.hoisted(() => ({ put: null as Promise<void> | null }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@/server/api", () => ({
  api: async (_path: string, options: { method: string }) => {
    calls.push(options.method);
    if (options.method === "PUT" && held.put) await held.put;
  },
}));
const parties = vi.hoisted(() => [{ id: "p", closedAt: null, startsAt: 0, endsAt: Number.MAX_SAFE_INTEGER }]);
vi.mock("@/server/crewData", () => ({ useCrewData: { getState: () => ({ parties }) } }));
vi.mock("@/system/askPermission", () => ({ askPermission: async () => ({ granted: true }) }));
const gps = vi.hoisted(() => ({
  watching: 0,
  position: Promise.resolve({ coords: { latitude: 1, longitude: 2, accuracy: 5 } }) as Promise<object>,
  watch: Promise.resolve(),
}));
vi.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getCurrentPositionAsync: () => gps.position,
  watchPositionAsync: async () => {
    await gps.watch;
    gps.watching += 1;
    return { remove: () => void (gps.watching -= 1) };
  },
}));

import { startSharing, stopSharing, useLiveShare } from "./liveShare";

function gate() {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(async () => {
  await stopSharing();
  calls.length = 0;
  held.put = null;
  gps.watching = 0;
  gps.position = Promise.resolve({ coords: { latitude: 1, longitude: 2, accuracy: 5 } });
  gps.watch = Promise.resolve();
  useLiveShare.setState({ error: null });
});

describe("sharing my position", () => {
  it("sends it, follows it, and removes it once switched off", async () => {
    expect(await startSharing("p")).toBe(true);
    expect(useLiveShare.getState().partyId).toBe("p");
    expect(gps.watching).toBe(1);
    await stopSharing();
    expect(gps.watching).toBe(0);
    expect(calls).toEqual(["PUT", "DELETE"]);
  });

  it("sends nothing when it is switched off while the position is looked for", async () => {
    const fix = gate();
    gps.position = fix.promise.then(() => ({ coords: { latitude: 1, longitude: 2, accuracy: 5 } }));
    const starting = startSharing("p");
    await settle();
    await stopSharing();
    fix.open();
    expect(await starting).toBe(false);
    expect(calls).not.toContain("PUT");
    expect(gps.watching).toBe(0);
    expect(useLiveShare.getState()).toMatchObject({ partyId: null, error: null });
  });

  it("removes a position that was on its way when it was switched off", async () => {
    const put = gate();
    held.put = put.promise;
    const starting = startSharing("p");
    await settle();
    await stopSharing();
    put.open();
    expect(await starting).toBe(false);
    expect(calls).toEqual(["PUT", "DELETE", "DELETE"]);
    expect(gps.watching).toBe(0);
  });

  it("drops a watch that starts after it was switched off", async () => {
    const watch = gate();
    gps.watch = watch.promise;
    const starting = startSharing("p");
    await settle();
    await stopSharing();
    watch.open();
    expect(await starting).toBe(false);
    expect(gps.watching).toBe(0);
  });

  it("says so, and leaves nothing on, when the phone has no position", async () => {
    gps.position = Promise.reject(new Error("no fix"));
    expect(await startSharing("p")).toBe(false);
    expect(useLiveShare.getState()).toMatchObject({ partyId: null, error: "unavailable" });
  });
});
