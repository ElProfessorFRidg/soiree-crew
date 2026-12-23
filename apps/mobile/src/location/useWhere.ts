import * as Location from "expo-location";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { refreshVenues, useVenueData } from "@/server/venueData";
import { permissionStatus } from "@/system/askPermission";
import type { Point } from "./distance";
import { guessPlace, type PlaceReading } from "./guessPlace";
import { knownHomes } from "./outing";

/** An older position could be the previous bar. */
const FRESH_MS = 3 * 60_000;

type Fix = Point & { accuracy: number | null };

/**
 * Where I seem to be, among my home and this crew's bars. Read when the screen opens and when the
 * app comes back, only when the system already allows it: this never asks. Nothing is sent.
 */
export function useWhere(crewId: string | undefined, on = true): PlaceReading & { here: Fix | null } {
  const [here, setHere] = useState<Fix | null>(null);
  const [homes, setHomes] = useState<Point[]>([]);
  const venues = useVenueData((state) => (crewId ? state.byCrew[crewId]?.venues : undefined));

  // Opened straight from the first screen, nothing has asked for this crew's bars yet.
  const unknown = on && crewId !== undefined && venues === undefined;
  useEffect(() => {
    if (unknown && crewId) void refreshVenues(crewId).catch(() => undefined);
  }, [unknown, crewId]);

  useEffect(() => {
    if (!on) return;
    let shown = true;
    const read = async () => {
      if (!(await permissionStatus("location")).granted) return;
      const known = await knownHomes();
      const at = (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS }).catch(() => null)) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      if (!shown) return;
      setHomes(known);
      setHere({ lat: at.coords.latitude, lng: at.coords.longitude, accuracy: at.coords.accuracy ?? null });
    };
    void read().catch(() => undefined);
    const back = AppState.addEventListener("change", (status) => {
      if (status === "active") void read().catch(() => undefined);
    });
    return () => {
      shown = false;
      back.remove();
    };
  }, [on]);

  return useMemo(() => ({ ...guessPlace(here, homes, venues ?? []), here }), [here, homes, venues]);
}
