import type { Translator } from "@/i18n";
import type { Crew, LiveParty, Party } from "@/server/crewData";

/**
 * Who the SOS button would reach, from what the phone already knows, so the screen can name them
 * before the press. The server decides for real, and its answer replaces this one.
 */
export function sosReach(me: string | undefined, crews: readonly Crew[], party: { party: Party; live: LiveParty | undefined } | null): string[] {
  if (!me) return [];
  const of = (crewId?: string) => crews.filter((c) => crewId === undefined || c.id === crewId).flatMap((c) => c.members.map((m) => [m.id, m.displayName] as const));
  const there = (party?.live?.members ?? []).filter((m) => m.response === "going").map((m) => [m.userId, m.displayName] as const);
  const named = (people: readonly (readonly [string, string])[]) => [...new Map(people.filter(([id]) => id !== me)).values()];
  const night = party ? named([...there, ...of(party.party.crewId)]) : [];
  return night.length ? night : named(of());
}

const SHOWN = 3;

/** "Jade et Tom" or "Jade, Tom et 4 autres": short enough to read with one eye. */
export function peopleText(names: readonly string[], i18n: Translator): string {
  if (names.length < 2) return names.join("");
  if (names.length <= SHOWN) return i18n.t("sosAlert.and", { names: names.slice(0, -1).join(", "), last: names[names.length - 1]! });
  return i18n.plural("sosAlert.andOthers", names.length - (SHOWN - 1), { names: names.slice(0, SHOWN - 1).join(", ") });
}
