import type { Birthday } from "@/server/calendarData";
import type { Party } from "@/server/crewData";
import type { Radar } from "@/server/radarData";

const HOUR_MS = 3_600_000;
/** A party that starts before this hour belongs to the evening before. */
const NIGHT_ENDS_HOUR = 6;
/** A birthday is often kept for the weekend: its party is looked for this many days around it. */
const BIRTHDAY_AROUND_DAYS = 7;

/** What to say when nobody is out tonight; null when someone is. */
export function whoIsOutText(statuses: readonly Pick<Radar["statuses"][number], "night" | "status">[], tonight: string): "radar.nobody" | "radar.nobodyOut" | null {
  const answered = statuses.filter((s) => s.night === tonight);
  if (!answered.length) return "radar.nobody";
  return answered.some((s) => s.status === "going_out" || s.status === "maybe") ? null : "radar.nobodyOut";
}

/** The parties still ahead: what waits for my answer, what I go to and what I said no to, soonest first. */
export function splitParties(parties: readonly Party[], now: number): { invitations: Party[]; going: Party[]; declined: Party[] } {
  const ahead = parties.filter((p) => p.closedAt === null && p.endsAt > now).sort((a, b) => a.startsAt - b.startsAt);
  // COM-05: a guest card stays while its crew can still be brought along.
  const waiting = (p: Party) => p.myResponse === "invited" || (p.myResponse === "going" && (p.guest?.mayBringCrew ?? false));
  return {
    invitations: ahead.filter(waiting),
    going: ahead.filter((p) => p.myResponse === "going" && !waiting(p)),
    declined: ahead.filter((p) => p.myResponse === "declined"),
  };
}

/** The party of this evening I have not answered: the one under way first, else the next to start. */
export function inviteTonight(parties: readonly Party[], now: number): Party | null {
  return splitParties(parties, now).invitations.find((p) => p.myResponse === "invited" && isTonight(p, now)) ?? null;
}

/** Under way, or starting this evening. */
function isTonight(party: Pick<Party, "startsAt">, now: number): boolean {
  const night = (at: number) => new Date(at - NIGHT_ENDS_HOUR * HOUR_MS).toDateString();
  return party.startsAt <= now || night(party.startsAt) === night(now);
}

/** "Not tonight" only answers a party of tonight. */
export const declineKey = (party: Pick<Party, "startsAt">, now: number) => (isTonight(party, now) ? "crew.declined" : "crew.declinedLater");

function daysBetween(night: string, at: number): number {
  const [y, m, d] = night.split("-").map(Number) as [number, number, number];
  const evening = new Date(at - NIGHT_ENDS_HOUR * HOUR_MS);
  return Math.round((new Date(evening.getFullYear(), evening.getMonth(), evening.getDate()).getTime() - new Date(y, m - 1, d).getTime()) / (24 * HOUR_MS));
}

/** What this crew already has on the evening of that day: two parties the same night split it in half without anyone meaning to. */
export function partyOn(parties: readonly Party[], crewId: string, day: number): Party | null {
  const evening = new Date(day).toDateString();
  return parties.find((p) => p.crewId === crewId && p.closedAt === null && new Date(p.startsAt - NIGHT_ENDS_HOUR * HOUR_MS).toDateString() === evening) ?? null;
}

/** Where the party is, unless its name says so already ("Soirée du vendredi, Le Zinc"). */
export function placeToShow(party: Pick<Party, "name" | "place">): string | null {
  const place = party.place?.trim();
  return place && !party.name.toLocaleLowerCase().includes(place.toLocaleLowerCase()) ? place : null;
}

/** The crew's own place of that name: the only case where the way there is known. */
export function placeOnMap<T extends { name: string }>(place: string | undefined, venues: readonly T[] | undefined): T | null {
  const wanted = place?.trim().toLocaleLowerCase();
  return (wanted && venues?.find((v) => v.name.trim().toLocaleLowerCase() === wanted)) || null;
}

/** QOL-21: the party this crew already planned for a birthday: that night's, or one close to it in their name. */
export function birthdayParty(parties: readonly Party[], crewId: string, birthday: Pick<Birthday, "name" | "date">): Party | null {
  const planned = parties.filter((p) => p.crewId === crewId && p.mood === "birthday");
  const name = birthday.name.toLocaleLowerCase();
  return (
    planned.find((p) => daysBetween(birthday.date, p.startsAt) === 0) ??
    planned.find((p) => Math.abs(daysBetween(birthday.date, p.startsAt)) <= BIRTHDAY_AROUND_DAYS && p.name.toLocaleLowerCase().includes(name)) ??
    null
  );
}
