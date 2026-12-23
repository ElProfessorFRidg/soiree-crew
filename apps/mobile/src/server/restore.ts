import { create } from "zustand";

/**
 * The first catch-up after an account opens on this phone: "running" until the drinks, the crews and the
 * nights came back, "failed" when the network gave up first (they then come at the next return to the app).
 */
export const useRestore = create<{ state: "running" | "done" | "failed" }>(() => ({ state: "running" }));
