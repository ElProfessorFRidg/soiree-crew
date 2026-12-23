import { router } from "expo-router";
import { useEffect } from "react";
import { isLiveForMe, iWasThere } from "@/party/rules";
import { useCrewData } from "@/server/crewData";
import { useAppStore } from "@/state/store";

const HOUR_MS = 3_600_000;
/** The morning after: from 6 am to 4 pm, within 20 hours of the party closing (QOL-20). */
const MORNING_FROM_HOUR = 6;
const MORNING_UNTIL_HOUR = 16;
const MORNING_WITHIN_MS = 20 * HOUR_MS;
/** Long enough to have gone home and slept a little: an after-party closed at 6 am is not a morning yet. */
const MORNING_AFTER_MS = 4 * HOUR_MS;
const NIGHT_FROM_HOUR = 21;
const NIGHT_UNTIL_HOUR = 9;

function endedAtNight(closedAt: number): boolean {
  const hour = new Date(closedAt).getHours();
  return hour >= NIGHT_FROM_HOUR || hour < NIGHT_UNTIL_HOUR;
}

export function morningParty(now = Date.now()): { id: string; name: string } | null {
  const hour = new Date(now).getHours();
  if (hour < MORNING_FROM_HOUR || hour >= MORNING_UNTIL_HOUR) return null;
  const shown = useAppStore.getState().morningShown;
  const { parties } = useCrewData.getState();
  const nights = parties.filter((p) => p.kind === "party" && p.myResponse === "going" && iWasThere(p));
  if (nights.some((p) => isLiveForMe(p, now))) return null;
  const party = nights
    .filter((p) => p.closedAt !== null && endedAtNight(p.closedAt) && now - p.closedAt >= MORNING_AFTER_MS && now - p.closedAt < MORNING_WITHIN_MS && !shown.includes(p.id))
    .sort((a, b) => b.closedAt! - a.closedAt!)[0];
  return party ? { id: party.id, name: party.name } : null;
}

export function markMorningShown(partyId: string): void {
  const shown = useAppStore.getState().morningShown;
  if (!shown.includes(partyId)) useAppStore.setState({ morningShown: [...shown, partyId].slice(-40) });
}

/** Opens the calm morning screen once per party, the first time the app comes up the morning after. */
export function useMorningAfter(): void {
  const parties = useCrewData((state) => state.parties);
  useEffect(() => {
    const party = morningParty();
    if (!party) return;
    markMorningShown(party.id);
    router.push({ pathname: "/morning", params: { id: party.id } });
  }, [parties]);
}
