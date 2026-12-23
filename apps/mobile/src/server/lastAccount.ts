import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** What this phone remembers of its last account once the session is gone, so coming back asks as little as possible. */
interface LastAccount {
  /** The address only: signing back in starts from it instead of the official server. */
  server: string | null;
  /** Kept when the session ended by itself, forgotten when the person chose to sign out. */
  username: string | null;
  /** The account has a password or an Apple identity. Null until its server said so. */
  canReturn: boolean | null;
}

const NOTHING: LastAccount = { server: null, username: null, canReturn: null };

export const useLastAccount = create<LastAccount>()(
  persist((): LastAccount => NOTHING, { name: "crew-last-account", storage: createJSONStorage(() => AsyncStorage) }),
);

/** The server a sign-in starts from: the one an invite names, else the last one used, else the official one. */
export function firstServer(invited: string | null, last: string | null, official: string | null): string | null {
  return invited ?? last ?? official;
}
