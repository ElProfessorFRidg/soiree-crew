import * as Location from "expo-location";
import { askPermission } from "@/system/askPermission";
import { Platform } from "react-native";
import { create } from "zustand";
import { api } from "@/server/api";
import { useCrewData } from "@/server/crewData";

/**
 * N-07: sharing my position with the crew during one party. Off by default, asked
 * for only when turned on, foreground only, and it stops by itself when the party ends.
 */
interface ShareState {
  partyId: string | null;
  lastSentAt: number | null;
  /** "blocked": refused for good, only the phone settings can turn it back on. */
  error: "denied" | "blocked" | "unavailable" | null;
}

export const useLiveShare = create<ShareState>(() => ({ partyId: null, lastSentAt: null, error: null }));

let watcher: Location.LocationSubscription | null = null;
/** Goes up at every stop: whatever an earlier start is still waiting for no longer counts. */
let turn = 0;
const WATCH_INTERVAL_MS = 60_000;

function partyIsLive(partyId: string): boolean {
  const now = Date.now();
  const party = useCrewData.getState().parties.find((p) => p.id === partyId);
  return !!party && party.closedAt === null && party.startsAt <= now && party.endsAt >= now;
}

const removePosition = (partyId: string) => api(`/v1/parties/${partyId}/location`, { method: "DELETE" }).catch(() => undefined);

async function send(partyId: string, coords: Location.LocationObjectCoords, mine: number): Promise<void> {
  if (mine !== turn) return;
  if (!partyIsLive(partyId)) {
    await stopSharing();
    return;
  }
  try {
    await api(`/v1/parties/${partyId}/location`, {
      method: "PUT",
      body: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? 999 },
    });
  } finally {
    // Switched off while this was on its way: it may have reached the server after the removal.
    if (mine !== turn && useLiveShare.getState().partyId !== partyId) await removePosition(partyId);
  }
  if (mine === turn) useLiveShare.setState({ lastSentAt: Date.now() });
}

export async function startSharing(partyId: string): Promise<boolean> {
  const asked = turn;
  const permission = await askPermission("location", "share");
  if (asked !== turn) return false;
  if (!permission.granted) {
    // "Pas maintenant" leaves the switch off without calling it a refusal.
    useLiveShare.setState({ error: permission.declined ? null : permission.canAskAgain ? "denied" : "blocked" });
    return false;
  }
  const stopped = stopSharing();
  const mine = turn;
  // On at once, so the switch can already turn it off while the first position is looked for.
  useLiveShare.setState({ partyId, error: null });
  try {
    await stopped;
    const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    await send(partyId, first.coords, mine);
    if (mine !== turn) return false;
    const started = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: WATCH_INTERVAL_MS, distanceInterval: 40 },
      (position) => {
        // A browser ignores timeInterval and may fire every second: the same pace by hand.
        const last = useLiveShare.getState().lastSentAt;
        if (Platform.OS === "web" && last !== null && Date.now() - last < WATCH_INTERVAL_MS) return;
        void send(partyId, position.coords, mine).catch(() => undefined);
      },
    );
    if (mine !== turn) {
      started.remove();
      return false;
    }
    watcher = started;
    return true;
  } catch {
    if (mine !== turn) return false;
    void stopSharing();
    useLiveShare.setState({ error: "unavailable" });
    return false;
  }
}

/** Ghost mode: stops the watch and removes my position from the server. */
export async function stopSharing(): Promise<void> {
  turn += 1;
  watcher?.remove();
  watcher = null;
  const { partyId } = useLiveShare.getState();
  useLiveShare.setState({ partyId: null, lastSentAt: null });
  if (partyId) await removePosition(partyId);
}

export interface FriendLocation {
  userId: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number;
  at: number;
}

export async function fetchFriendLocations(partyId: string): Promise<FriendLocation[]> {
  const data = await api<{ locations: FriendLocation[] }>(`/v1/parties/${partyId}/locations`);
  return data.locations;
}
