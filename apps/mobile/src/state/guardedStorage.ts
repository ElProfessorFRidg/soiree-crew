import type { PersistStorage, StorageValue } from "zustand/middleware";

interface TextStorage {
  getItem(name: string): Promise<string | null>;
  setItem(name: string, value: string): Promise<void>;
  removeItem(name: string): Promise<void>;
}

/**
 * The JSON storage of a persisted store, closed to writes until `open` is called. The store writes
 * on every change, so one that is still loading, or that failed to load, would replace what is saved
 * with its defaults.
 */
export function guardedStorage<S>(storage: TextStorage): PersistStorage<S> & { open: () => void } {
  let opened = false;
  return {
    open: () => {
      opened = true;
    },
    getItem: async (name) => {
      const text = await storage.getItem(name);
      if (text === null) return null;
      try {
        return JSON.parse(text) as StorageValue<S>;
      } catch {
        // Cut short by a crash, it will never parse: set aside whole, so the app can save again.
        await storage.setItem(`${name}.unreadable`, text);
        return null;
      }
    },
    setItem: async (name, value) => {
      if (opened) await storage.setItem(name, JSON.stringify(value));
    },
    removeItem: (name) => storage.removeItem(name),
  };
}
