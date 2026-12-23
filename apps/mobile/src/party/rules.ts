import { EVENING_LATEST_HOUR } from "@crew/units";

// Which party I am at, who is really there, and what can be done with it: read by the screens, the
// reminders, the widget and the Live Activity, so they never disagree. Plain data in, no imports of
// screens or stores.

/** N-25: how long after a night ends someone may still be on the way home. */
export const HOME_CHECK_MS = 12 * 3_600_000;
/** O-40: a party ended by hand can be taken back; what the phone says about its end waits this long. */
export const CLOSE_UNDO_MS = 5 * 60_000;
/** O-40: how long the server lets a party ended by hand start again. */
const REOPEN_MS = 30 * 60_000;
/** On a trip, the night's dare stays out of the way until this hour. */
const TRIP_EVENING_HOUR = 17;

export interface PartyTimes {
  kind?: string;
  myResponse: string;
  startsAt: number;
  endsAt: number;
  closedAt: number | null;
  /** My first sign of being there; null for none yet, missing on an older server. */
  myArrivedAt?: number | null;
}

/** The party this person is at: they said yes, it has started, nobody closed it and its end is not past. */
export const isLiveForMe = (p: PartyTimes, now: number): boolean => p.myResponse === "going" && p.closedAt === null && p.startsAt <= now && p.endsAt >= now;

/** Two parties at once: a night out before the trip around it, then the one that started last. The server files drinks the same way. */
export function currentParty<P extends PartyTimes>(parties: readonly P[], now: number): P | null {
  const nightFirst = (p: P) => (p.kind === "trip" ? 0 : 1);
  return parties.filter((p) => isLiveForMe(p, now)).sort((a, b) => nightFirst(b) - nightFirst(a) || b.startsAt - a.startsAt)[0] ?? null;
}

const endOf = (p: PartyTimes) => p.closedAt ?? p.endsAt;

function justEnded<P extends PartyTimes>(parties: readonly P[], now: number): P[] {
  return parties.filter((p) => p.myResponse === "going" && endOf(p) <= now && now - endOf(p) < HOME_CHECK_MS).sort((a, b) => endOf(b) - endOf(a));
}

/** False only when the server says I never showed up: a yes alone is not being there. */
export const iWasThere = (p: PartyTimes): boolean => p.myArrivedAt !== null;

/** N-25: the night I was at that ended in the last hours. A trip ends on the way back, in the daytime: nobody is asked. */
export function endedParty<P extends PartyTimes>(parties: readonly P[], now: number): P | null {
  return justEnded(parties, now).find((p) => p.kind !== "trip" && iWasThere(p)) ?? null;
}

/** HUB-02: the party an "I'm home" tapped outside the app speaks of, the planned end past or not. */
export function homeActionParty<P extends PartyTimes>(parties: readonly P[], now: number): P | null {
  return currentParty(parties, now) ?? justEnded(parties, now)[0] ?? null;
}

/** QOL-02: when the evening of this party began. Each day of a trip has its own evening, so none for a trip. */
export const eveningStart = (party: PartyTimes | null | undefined): number | null => (party && party.kind !== "trip" ? party.startsAt : null);

interface MemberSigns {
  lastActivityAt: number | null;
  arrivedAt?: number | null;
  /** N-29: the last thing the person did in the app themself; missing on an older server. */
  lastSeenAt?: number | null;
}

/** A sign from the person themself. Without one, the yes stayed on the sofa: no question, no list. */
export const wasThere = (m: MemberSigns): boolean => (m.arrivedAt ?? m.lastActivityAt ?? null) !== null;

export const silenceMs = (m: MemberSigns, now: number): number => Math.max(0, now - (m.lastSeenAt ?? m.lastActivityAt ?? now));

/** O-37: who speeds up and who slows down, the last hour against the one before. One drink is not a pace. */
export function paceTrend(pace: { lastHour: number; previousHour: number } | null | undefined): "up" | "down" | null {
  if (!pace || Math.max(pace.lastHour, pace.previousHour) < 2 || pace.lastHour === pace.previousHour) return null;
  return pace.lastHour > pace.previousHour ? "up" : "down";
}

/** N-25: am I asked whether I am home, and who else is not there yet. */
export function homeCheckView<M extends MemberSigns & { userId: string; response: string; homeSafeAt: number | null }>(members: readonly M[], me: string | undefined): { asked: boolean; missing: M[] } {
  const out = members.filter((m) => m.response === "going" && m.homeSafeAt === null && wasThere(m));
  return { asked: out.some((m) => m.userId === me), missing: out.filter((m) => m.userId !== me) };
}

/** On a trip, "home" said on an earlier evening is over: tonight this person is out again. */
export function homeStill(homeSafeAt: number | null, kind: string | undefined, now: number): number | null {
  if (homeSafeAt === null || kind !== "trip") return homeSafeAt;
  const day = new Date(now);
  if (day.getHours() < EVENING_LATEST_HOUR) day.setDate(day.getDate() - 1);
  return homeSafeAt < day.setHours(EVENING_LATEST_HOUR, 0, 0, 0) ? null : homeSafeAt;
}

/**
 * N-25: what becomes of the question the phone asks at the end of the night. `loggedAt` is the last
 * thing logged on this phone: in a basement without network, the server does not know I am there.
 */
export function homeCheckPlan(party: PartyTimes, me: { homeSafeAt: number | null; loggedAt: number | null }, now: number): "ask" | "drop" | "leave" {
  if (party.kind === "trip" || !isLiveForMe(party, now)) return "leave";
  if (me.homeSafeAt !== null) return "drop";
  return iWasThere(party) || (me.loggedAt !== null && me.loggedAt >= party.startsAt) ? "ask" : "leave";
}

/** O-40: what the party's creator and its crew's admins may do with it now. Undoing and moving came with `myArrivedAt`. */
export function planActions(
  party: PartyTimes & { createdBy?: string },
  { me, crewRole }: { me: string | undefined; crewRole: "admin" | "member" | undefined },
  now: number,
): { move: boolean; cancel: boolean; close: boolean; undoClose: boolean; reopen: boolean } {
  const runs = crewRole !== undefined && (crewRole === "admin" || party.createdBy === me);
  const recent = party.myArrivedAt !== undefined;
  const open = runs && party.closedAt === null;
  const planned = open && recent && party.startsAt > now;
  const live = open && party.startsAt <= now && party.endsAt >= now;
  const reopen = runs && recent && party.closedAt !== null && party.endsAt > now && now - party.closedAt < REOPEN_MS;
  return { move: planned, cancel: planned, close: live, undoClose: live && recent, reopen };
}

/** JOY-12: a dare is for the evening: not over breakfast on a trip, not in bed. */
export const dareTime = (kind: string | undefined, home: boolean, hour: number, dayBoundaryHour: number): boolean => !home && (kind !== "trip" || hour >= TRIP_EVENING_HOUR || hour < dayBoundaryHour);

/**
 * The dare of a crew's night: the same on every phone, and never one of the last nights again.
 * The crew's own dares take every other night, so three of them do not come back every weekend.
 */
export function dareOf(own: readonly string[], deck: readonly string[], crewId: string, night: string): { dare: string | undefined; ours: boolean } {
  const day = Math.round(Date.parse(`${night}T00:00:00Z`) / 86_400_000);
  const ours = own.length > 0 && (day % 2 === 0 || deck.length === 0);
  const pool = ours ? own : deck;
  if (!pool.length) return { dare: undefined, ours: false };
  let start = 0;
  for (const c of crewId) start = (start * 31 + c.charCodeAt(0)) >>> 0;
  // One step per night the pool is used: every card goes by before the first one comes back.
  const turn = own.length > 0 && deck.length > 0 ? Math.floor(day / 2) : day;
  return { dare: pool[(start + turn) % pool.length], ours };
}

/** The night is over at this hour for whoever logged nothing; before it, someone may still be out. */
const MORNING_STARTS_HOUR = 5;
const NOON = 12;
/** Until this hour, a level left from last night is this morning's business. */
const AFTER_A_NIGHT_ENDS_HOUR = 15;

/**
 * A morning at home: water is the first button and nobody is asked about dinner. It ends at noon,
 * or in the afternoon while last night still shows in the figure; a first drink or a party ends it at once.
 */
export function isMorning({ hour, bac, drinksTonight, atParty }: { hour: number; bac: number; drinksTonight: number; atParty: boolean }): boolean {
  if (drinksTonight > 0 || atParty) return false;
  if (bac > 0) return hour < AFTER_A_NIGHT_ENDS_HOUR;
  return hour >= MORNING_STARTS_HOUR && hour < NOON;
}

export const liveRoute = (partyId: string) => ({ pathname: "/live" as const, params: { id: partyId } });

/** A night leads to what it is now: the live screen while it goes on, its recap once over. */
export const nightRoute = (partyId: string, parties: readonly { id: string; closedAt: number | null }[]) =>
  parties.some((p) => p.id === partyId && p.closedAt === null) ? liveRoute(partyId) : { pathname: "/recap" as const, params: { id: partyId } };
