import type { Crew, LiveParty } from "@/server/crewData";

export interface Person {
  id: string;
  displayName: string;
}

/**
 * Who a pot, a game or "whose place is it" can be about: the crew when it is one of mine, otherwise
 * the people who are at the party. A party without a crew works like any other this way.
 */
export function peopleFor(crews: readonly Pick<Crew, "id" | "members">[], crewId: string | null | undefined, live: Pick<LiveParty, "members"> | undefined): Person[] {
  const crew = crews.find((c) => c.id === crewId);
  if (crew) return crew.members;
  return (live?.members ?? []).filter((m) => m.response === "going").map((m) => ({ id: m.userId, displayName: m.displayName }));
}
