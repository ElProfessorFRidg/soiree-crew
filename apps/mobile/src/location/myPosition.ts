import * as Location from "expo-location";
import { create } from "zustand";
import { permissionStatus } from "@/system/askPermission";
import type { LatLng } from "@/motion/math/map";

// My own position for a map on screen. It is read only while the map shows and only when the system
// already allows it: this never asks. It stays in memory, nothing is stored or sent to our server.

/** A map that waits longer than this for a first position shows something else meanwhile. */
const FIRST_FIX_WAIT_MS = 3_000;
/** An older position could be another town. */
const LAST_KNOWN_MAX_AGE_MS = 30 * 60_000;
const MOVED_M = 15;

interface MyPosition {
  here: LatLng | null;
  /** True once it is known whether a position is coming, so a map never opens on the wrong town first. */
  settled: boolean;
}

export const useMyPosition = create<MyPosition>(() => ({ here: null, settled: false }));

export function setMyPosition(here: LatLng): void {
  useMyPosition.setState({ here, settled: true });
}

const toPoint = (position: Location.LocationObject): LatLng => ({ lat: position.coords.latitude, lng: position.coords.longitude });

/** Follows my position until the returned function is called. Does nothing without the permission. */
export function followMyPosition({ slow = false }: { slow?: boolean } = {}): () => void {
  let on = true;
  let fresh = false;
  let watcher: Location.LocationSubscription | null = null;
  const settle = () => {
    if (on) useMyPosition.setState({ settled: true });
  };
  const wait = setTimeout(settle, FIRST_FIX_WAIT_MS);

  const start = async () => {
    if (!(await permissionStatus("location")).granted) {
      // Taken back in the settings: the old position goes too.
      if (on) useMyPosition.setState({ here: null, settled: true });
      return;
    }
    if (!on) return;
    // The phone often knows where it is already: that shows at once, the watch then corrects it.
    void Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS })
      .then((last) => {
        if (on && last && !fresh) setMyPosition(toPoint(last));
      })
      .catch(() => undefined);
    const started = await Location.watchPositionAsync(
      { accuracy: slow ? Location.Accuracy.Low : Location.Accuracy.Balanced, distanceInterval: MOVED_M },
      (position) => {
        if (!on) return;
        fresh = true;
        setMyPosition(toPoint(position));
      },
    );
    if (on) watcher = started;
    else started.remove();
  };
  void start().catch(settle);

  return () => {
    on = false;
    clearTimeout(wait);
    watcher?.remove();
    watcher = null;
  };
}
