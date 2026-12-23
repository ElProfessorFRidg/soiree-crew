import { useAppStore } from "@/state/store";
import { useCrewData, useLiveParty, type Crew } from "./crewData";

/** The first of these crews I am still in: the one asked for, tonight's party's, the last one looked at, then my first. */
export function chooseCrew<T extends { id: string }>(crews: readonly T[], asked: string | null | undefined, live: string | null | undefined, last: string | null): T | null {
  for (const id of [asked, live, last]) {
    const found = crews.find((c) => c.id === id);
    if (found) return found;
  }
  return crews[0] ?? null;
}

/** The crew a screen opens on; `asked` is the crew its route names, if any. */
export function useDefaultCrew(asked?: string | null): Crew | null {
  const crews = useCrewData((state) => state.crews);
  const live = useLiveParty()?.party.crewId;
  const last = useAppStore((state) => state.lastCrewId);
  return chooseCrew(crews, asked, live, last);
}

/** Called by the crew switchers, so the next screen and the next launch open on the same crew. */
export function rememberCrew(crewId: string): void {
  if (useAppStore.getState().lastCrewId !== crewId) useAppStore.setState({ lastCrewId: crewId });
}
