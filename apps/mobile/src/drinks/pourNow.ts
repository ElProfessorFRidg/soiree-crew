import { eveningStart, currentParty } from "@/party/rules";
import { useCrewData } from "@/server/crewData";
import { useSession } from "@/server/session";
import { useVenueData } from "@/server/venueData";
import { useAppStore } from "@/state/store";
import { housePintAbvAt } from "./housePint";
import { pourOf } from "./pour";
import type { DrinkPreset } from "./presets";

/** The live party where I said I drive tonight, if any. */
export function drivingParty(now = Date.now()): string | null {
  const me = useSession.getState().session?.userId;
  if (!me) return null;
  const { parties, live } = useCrewData.getState();
  const party = currentParty(parties, now);
  if (!party) return null;
  return live[party.id]?.members.find((m) => m.userId === me)?.designatedDriver ? party.id : null;
}

/** What one tap logs right now, wherever the tap comes from. */
export function pourNow(now = Date.now()): DrinkPreset {
  const { drinks, drinkVenues, hiddenRowDrinks, preferences } = useAppStore.getState();
  const venueId = useVenueData.getState().openCheckIn?.venueId ?? null;
  return pourOf({
    now,
    drinks,
    venues: drinkVenues,
    hidden: hiddenRowDrinks,
    venueId,
    houseAbv: housePintAbvAt(venueId),
    driving: drivingParty(now) !== null,
    unitSystem: preferences.unitSystem,
    dayBoundaryHour: preferences.dayBoundaryHour,
    partyStartsAt: eveningStart(currentParty(useCrewData.getState().parties, now)),
  });
}
