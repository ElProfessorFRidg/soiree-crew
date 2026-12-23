import { useMemo } from "react";
import { useCrewData } from "@/server/crewData";
import { peopleFor, type Person } from "./peopleFor";

export function usePeople(crewId: string | null | undefined, partyId?: string | null): Person[] {
  const crews = useCrewData((state) => state.crews);
  const live = useCrewData((state) => (partyId ? state.live[partyId] : undefined));
  return useMemo(() => peopleFor(crews, crewId, live), [crews, crewId, live]);
}
