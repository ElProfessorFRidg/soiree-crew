import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Point } from "./distance";
import { homeAfter, type SavedHome } from "./homeRule";

// Home, as the person said it by choosing "Chez moi" for a party. It stays on this phone: the
// server learns that a party is at someone's home, never where that home is.

const HOME_KEY = "crew-home-v1";

export async function saidHome(): Promise<SavedHome | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(HOME_KEY)) ?? "null") as Partial<SavedHome> | null;
    return typeof saved?.lat === "number" && typeof saved.lng === "number" ? { lat: saved.lat, lng: saved.lng, ...(saved.other ? { other: saved.other } : {}) } : null;
  } catch {
    return null;
  }
}

export const rememberHome = async (here: Point): Promise<void> => AsyncStorage.setItem(HOME_KEY, JSON.stringify(homeAfter(await saidHome(), here))).catch(() => undefined);

/** Another account on this phone: another person, another home. */
export const forgetHome = (): Promise<void> => AsyncStorage.removeItem(HOME_KEY).catch(() => undefined);
