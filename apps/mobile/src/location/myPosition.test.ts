import { beforeEach, describe, expect, it, vi } from "vitest";

const system = vi.hoisted(() => ({
  granted: true,
  last: null as object | null,
  watching: 0,
  asked: 0,
  move: (_lat: number, _lng: number) => undefined as void,
}));
vi.mock("@/system/askPermission", () => ({ permissionStatus: async () => ({ granted: system.granted, canAskAgain: true }) }));
vi.mock("expo-location", () => ({
  Accuracy: { Low: 2, Balanced: 3 },
  requestForegroundPermissionsAsync: async () => {
    system.asked += 1;
    return { granted: true };
  },
  getLastKnownPositionAsync: async () => system.last,
  watchPositionAsync: async (_options: object, onMove: (position: object) => void) => {
    system.watching += 1;
    system.move = (latitude, longitude) => onMove({ coords: { latitude, longitude } });
    return { remove: () => void (system.watching -= 1) };
  },
}));

import { followMyPosition, useMyPosition } from "./myPosition";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const lyon = { lat: 45.76, lng: 4.84 };

beforeEach(() => {
  useMyPosition.setState({ here: null, settled: false });
  system.granted = true;
  system.last = null;
  system.watching = 0;
  system.asked = 0;
});

describe("my position on the map", () => {
  it("shows the last known position at once, then follows", async () => {
    system.last = { coords: { latitude: lyon.lat, longitude: lyon.lng } };
    const stop = followMyPosition();
    await settle();
    expect(useMyPosition.getState()).toEqual({ here: lyon, settled: true });
    system.move(45.77, 4.85);
    expect(useMyPosition.getState().here).toEqual({ lat: 45.77, lng: 4.85 });
    stop();
    expect(system.watching).toBe(0);
  });

  it("never asks and reads nothing without the permission", async () => {
    system.granted = false;
    useMyPosition.setState({ here: lyon });
    const stop = followMyPosition();
    await settle();
    expect(system.asked).toBe(0);
    expect(system.watching).toBe(0);
    expect(useMyPosition.getState()).toEqual({ here: null, settled: true });
    stop();
  });

  it("leaves no watcher behind when the screen closes before the watch starts", async () => {
    const stop = followMyPosition();
    stop();
    await settle();
    expect(system.watching).toBe(0);
  });
});
