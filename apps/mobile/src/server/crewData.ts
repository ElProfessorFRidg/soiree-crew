import { markFirstRun } from "@/onboarding/firstRunMarks";
import { useMemo } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { currentParty, endedParty, eveningStart, homeCheckPlan, homeStill, hostsAtHome, isLiveForMe, iWasThere } from "@/party/rules";
import { providePartyNow } from "@/reminders/context";
import { cancelHomeCheck, notifyRecapReady, refreshReminders, scheduleHomeCheck, takeBackRecap } from "@/reminders/reminders";
import { api, ApiError } from "./api";
export { hostsAtHome, isLiveForMe } from "@/party/rules";
import { sessionStillCurrent, useSession } from "./session";
import { rememberFaces } from "./faces";

export interface CrewMember {
  id: string;
  username: string;
  displayName: string;
  nickname: string | null;
  /** QOL-11: who gave the nickname, shown so the crew can see it and undo it. */
  nicknameSetBy?: string | null;
  role: "admin" | "member";
  /** PROF-02: only from people who show their photo. */
  photoUrl?: string;
}

export const CREW_KINDS = ["friends", "school", "family", "work", "sport", "other"] as const;
export type CrewKind = (typeof CREW_KINDS)[number];

/** What a public crew is, in the listing (server migration 042). */
export const CREW_CATEGORIES = ["bars", "students", "sport", "flatmates", "colleagues", "other"] as const;
export type CrewCategory = (typeof CREW_CATEGORIES)[number];
/** Same caps as the server's: the fields stop there instead of failing on save. */
export const CREW_CITY_MAX = 60;
export const CREW_DESCRIPTION_MAX = 200;

export interface Crew {
  id: string;
  name: string;
  /** Friends, school, family...: one person is often in several. */
  kind?: CrewKind;
  /** Public: listed on the server, joinable without an invite. */
  open?: boolean;
  description?: string;
  category?: CrewCategory | null;
  city?: string | null;
  role: "admin" | "member";
  leaderboardEnabled: boolean;
  /** <ai_features>: opt-in per crew, off by default. */
  aiEnabled?: boolean;
  /** The server has a provider and the crew opted in. */
  aiAvailable?: boolean;
  /** COM-04: the crew's name may show on public profiles. */
  publicName?: boolean;
  me: { leaderboardOptOut: boolean; territoryOptOut: boolean };
  members: CrewMember[];
}

export type PartyMood = "party" | "home" | "apero" | "dinner" | "games" | "movie" | "birthday" | "champagne" | "sunset" | "costume" | "wine" | "fire" | "night" | "tropical";
export type PartyResponse = "invited" | "going" | "declined";

/** Where a party is, in words: a bar of the crew, someone's home, outside. Never a position. */
/** A bar without an id is just "in a bar": nobody has to add it first. */
export type PlaceChoice = { kind: "venue"; venueId: string | null } | { kind: "home"; hostId: string | null } | { kind: "outside" };
export interface PartyPlace {
  kind: PlaceChoice["kind"];
  venueId: string | null;
  hostId: string | null;
  /** The bar's name, or the host's. Null when nobody said whose home it is. */
  name: string | null;
}

export interface Party {
  id: string;
  crewId: string;
  name: string;
  mood: PartyMood;
  kind: "party" | "trip";
  startsAt: number;
  endsAt: number;
  closedAt: number | null;
  live: boolean;
  myResponse: PartyResponse;
  /** COM-05: the place where the hosts opened the party to join requests. */
  openVenueId?: string | null;
  /** COM-05: I created it or admin its crew, so I open it and decide on join requests. */
  host?: boolean;
  /** COM-05: a party of another crew I was invited to, by whom, and whether I may bring my crew. */
  guest?: { invitedBy: string | null; mayBringCrew: boolean };
  /** N-29: minutes without a sign of life before the party is told. */
  quietAfterMinutes?: number;
  createdBy?: string;
  /** Null until someone says it. Missing on a server from before places. */
  place?: PartyPlace | null;
  /** Launched without a crew: the people there are the party, and nothing outlives the night unless it is kept. */
  withoutCrew?: boolean;
  /** My first sign of being there, null for none yet. Missing on servers that also cannot move, cancel or reopen a party. */
  myArrivedAt?: number | null;
  /** Who said yes, and who of them is there now. */
  going?: { id: string; name: string; there: boolean }[];
}

export interface LiveMember {
  userId: string;
  displayName: string;
  response: PartyResponse;
  designatedDriver: boolean;
  homeSafeAt: number | null;
  batteryLow: boolean;
  /** N-36: not feeling well since then. */
  unwellAt?: number | null;
  lastActivityAt: number | null;
  /** N-29: the last thing this person did in the app themself. */
  lastSeenAt?: number | null;
  bac: number | null;
  trend: "rising" | "falling" | "steady" | null;
  drinks: number;
  water: number;
  quiet: boolean;
  /** N-27: leader of the group this member goes home with (themself when leading). */
  homeWith: string | null;
  homeMode: HomeMode | null;
  homeOfferFrom: string | null;
  /** O-37: first sign of life at the party. */
  arrivedAt?: number | null;
  /** QOL-10: since when the battery is under 10 %. */
  batteryLowAt?: number | null;
  /** QOL-10: the last position shared before the phone ran low, for the people at the party. */
  lastKnown?: { lat: number; lng: number; accuracy: number; at: number } | null;
  /** HUB-01: the venue this member is checked in at. */
  venue?: { id: string; name: string } | null;
  /** O-37: drinks in the last hour and in the hour before. */
  pace?: { lastHour: number; previousHour: number } | null;
}

export type HomeMode = "walk" | "car" | "ride" | "transit";

export async function setGoingHome(
  partyId: string,
  input: { withUserId?: string | null; mode?: HomeMode | null; offerTo?: string; answerOffer?: boolean },
): Promise<void> {
  await api(`/v1/parties/${partyId}/home`, { method: "POST", body: input });
  await refreshLiveParty(partyId).catch(() => undefined);
}

export interface LiveParty {
  party: Omit<Party, "myResponse">;
  members: LiveMember[];
  serverTime: number;
  fetchedAt: number;
}

interface CrewState {
  crews: Crew[];
  parties: Party[];
  live: Record<string, LiveParty>;
  /** My check-in still open according to the server, and when it was asked (venueData.ts keeps the live one). */
  checkIn?: { open: { id: string; venueId: string; at: number } | null; askedAt: number };
}

/** Cached server data, kept on the device so crew screens read offline (SYNC-05: a cache, never the truth). */
export const useCrewData = create<CrewState>()(
  persist((): CrewState => ({ crews: [], parties: [], live: {} }), {
    name: "crew-data-v1",
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

export async function refreshCrews(): Promise<void> {
  const requestSession = useSession.getState().session;
  const { crews } = await api<{ crews: Crew[] }>("/v1/crews");
  if (!sessionStillCurrent(requestSession)) return;
  rememberFaces(crews.flatMap((crew) => crew.members));
  useCrewData.setState({ crews });
}

export async function refreshParties(): Promise<void> {
  const requestSession = useSession.getState().session;
  const askedAt = Date.now();
  const { parties, checkIn } = await api<{ parties: Party[]; checkIn?: { id: string; venueId: string; at: number } | null }>("/v1/parties");
  if (!sessionStillCurrent(requestSession)) return;
  const before = useCrewData.getState().parties;
  useCrewData.setState({ parties, ...(checkIn === undefined ? {} : { checkIn: { open: checkIn, askedAt } }) });
  // Called off, or a crew I left: nothing more is asked about it.
  for (const gone of before) if (!parties.some((p) => p.id === gone.id)) void cancelHomeCheck(gone.id).catch(() => undefined);
  const now = Date.now();
  // O-41: a party I was at closed in the last day, its recap is ready.
  const dayAgo = now - 24 * 3_600_000;
  for (const party of parties) {
    if (party.closedAt === null) void takeBackRecap(party.id).catch(() => undefined);
    else if (party.myResponse === "going" && iWasThere(party) && party.closedAt > dayAgo) void notifyRecapReady(party).catch(() => undefined);
  }
  // Keep the live view of the party in progress current.
  const live = currentParty(parties, now);
  if (live) await refreshLiveParty(live.id);
  void planHomeCheck().catch(() => undefined);
}

/**
 * N-25: the "are you home?" question waits for the end of the night I am at. `loggedAt` is my last
 * drink or water: without network, the phone alone knows I am there.
 */
export async function planHomeCheck(loggedAt: number | null = null): Promise<void> {
  const now = Date.now();
  const { parties, live } = useCrewData.getState();
  const party = currentParty(parties, now);
  if (!party) return;
  // Two parties at once end with one question, about the one I am at.
  for (const other of parties) if (other.id !== party.id && isLiveForMe(other, now)) await cancelHomeCheck(other.id);
  const plan = homeCheckPlan(party, { homeSafeAt: homeSafeAtOf(party.id, live), loggedAt, hosts: hostsAtHome(party, useSession.getState().session?.userId) }, now);
  if (plan === "ask") await scheduleHomeCheck(party);
  else if (plan === "drop") await cancelHomeCheck(party.id);
}

function homeSafeAtOf(partyId: string, live: Record<string, LiveParty>): number | null {
  const me = useSession.getState().session?.userId;
  return live[partyId]?.members.find((m) => m.userId === me)?.homeSafeAt ?? null;
}

export async function refreshLiveParty(partyId: string): Promise<void> {
  const requestSession = useSession.getState().session;
  const data = await api<Omit<LiveParty, "fetchedAt">>(`/v1/parties/${partyId}/live`);
  if (!sessionStillCurrent(requestSession)) return;
  const fetchedAt = Date.now();
  const members = data.members.map((m) => ({ ...m, homeSafeAt: homeStill(m.homeSafeAt, data.party.kind, fetchedAt) }));
  useCrewData.setState((state) => ({ live: { ...state.live, [partyId]: { ...data, members, fetchedAt } } }));
}

/** What a write just changed, shown at once: the refresh that follows it may fail without undoing it. */
function patchParty(partyId: string, change: Partial<Party>): void {
  useCrewData.setState((state) => ({ parties: state.parties.map((p) => (p.id === partyId ? { ...p, ...change } : p)) }));
}

export async function createCrew(name: string, kind: CrewKind = "friends", listing: { open?: boolean; category?: CrewCategory } = {}): Promise<string> {
  const { crew } = await api<{ crew: { id: string } }>("/v1/crews", { method: "POST", body: { name, kind, ...listing } });
  await refreshCrews().catch(() => undefined);
  return crew.id;
}

export async function createInvite(crewId: string): Promise<{ code: string; url: string; expiresAt: number }> {
  const invite = await api<{ code: string; url: string; expiresAt: number }>(`/v1/crews/${crewId}/invites`, { method: "POST" });
  // The first-run checklist: "Invite un pote" ticks once a link exists to send.
  markFirstRun("invited");
  return invite;
}

/** What the code opened: a crew, or tonight's party. */
export interface Joined {
  crewId: string;
  partyId?: string;
}

export async function acceptInvite(code: string): Promise<Joined> {
  const joined = await api<Joined>(`/v1/invites/${encodeURIComponent(code.trim().toUpperCase())}/accept`, { method: "POST" });
  await Promise.allSettled([refreshCrews(), refreshParties()]);
  return joined;
}

/** The crew goes with its nights and what the phone would still ask about them; a party I am a guest at does not come from being in the crew. */
function dropCrew(crewId: string): void {
  const goes = (p: Party) => p.crewId === crewId && !p.guest;
  for (const party of useCrewData.getState().parties.filter(goes)) void cancelHomeCheck(party.id).catch(() => undefined);
  useCrewData.setState((state) => ({ crews: state.crews.filter((c) => c.id !== crewId), parties: state.parties.filter((p) => !goes(p)) }));
}

export async function leaveCrew(crewId: string): Promise<void> {
  await api(`/v1/crews/${crewId}/members/me`, { method: "DELETE" });
  dropCrew(crewId);
  await Promise.allSettled([refreshCrews(), refreshParties()]);
}

export interface NewParty {
  /** One per form, the same on a retry: the party is created once. */
  id: string;
  /** Without one, people come in with the code of the party. */
  crewId?: string;
  name: string;
  mood: PartyMood;
  kind: "party" | "trip";
  startsAt: number;
  endsAt: number;
  place?: PlaceChoice | null;
}

export async function createParty(input: NewParty): Promise<void> {
  await api("/v1/parties", { method: "POST", body: input }).catch((error: unknown) => {
    // An earlier try did reach the server, only its answer was lost.
    if (!(error instanceof ApiError && error.failure.kind === "http" && error.failure.code === "exists")) throw error;
  });
  await refreshParties().catch(() => undefined);
}

/** The code people scan to come into this party. The server gives the same one all night. */
export const createPartyInvite = (partyId: string) => api<{ code: string; url: string; expiresAt: number }>(`/v1/parties/${partyId}/invites`, { method: "POST" });

/** Turns the people of a party without a crew into one. Each of them is asked first. */
export async function keepGroup(partyId: string, name: string): Promise<{ crewId: string; asked: number }> {
  const kept = await api<{ crewId: string; asked: number }>(`/v1/parties/${partyId}/keep`, { method: "POST", body: { name } });
  await Promise.allSettled([refreshCrews(), refreshParties()]);
  return kept;
}

/** Tells the party where it is. The answer carries the names, so the row changes at once. */
export async function setPartyPlace(partyId: string, choice: PlaceChoice): Promise<void> {
  const { place } = await api<{ place: PartyPlace | null }>(`/v1/parties/${partyId}/place`, { method: "PUT", body: { place: choice } });
  patchParty(partyId, { place });
}

/** Optimistic reply to an invitation (O-36): the card moves at once and comes back if the server refuses. */
export async function respondToParty(partyId: string, response: "going" | "declined"): Promise<void> {
  const before = useCrewData.getState().parties.find((p) => p.id === partyId)?.myResponse;
  patchParty(partyId, { myResponse: response });
  try {
    await api(`/v1/parties/${partyId}/response`, { method: "POST", body: { response } });
  } catch (error) {
    if (before) patchParty(partyId, { myResponse: before });
    throw error;
  }
  if (response === "declined") void cancelHomeCheck(partyId).catch(() => undefined);
  await refreshParties().catch(() => undefined);
}

export async function setPartyStatus(
  partyId: string,
  status: { homeSafe?: boolean; designatedDriver?: boolean; batteryLow?: boolean; unwell?: boolean },
): Promise<void> {
  await api(`/v1/parties/${partyId}/status`, { method: "POST", body: status });
  if (status.homeSafe) void cancelHomeCheck(partyId);
  const me = useSession.getState().session?.userId;
  const at = Date.now();
  const { homeSafe, unwell, ...flags } = status;
  const change: Partial<LiveMember> = { ...flags, ...(homeSafe === undefined ? {} : { homeSafeAt: homeSafe ? at : null }), ...(unwell === undefined ? {} : { unwellAt: unwell ? at : null }) };
  useCrewData.setState((state) => {
    const live = state.live[partyId];
    if (!live) return state;
    return { live: { ...state.live, [partyId]: { ...live, members: live.members.map((m) => (m.userId === me ? { ...m, ...change } : m)) } } };
  });
  // Home: the reminders of the night stop at once.
  if (homeSafe !== undefined) void refreshReminders().catch(() => undefined);
  await refreshLiveParty(partyId).catch(() => undefined);
}

/** N-29: "with me": this person's phone is in a pocket, they are fine. */
export async function sayWithMe(partyId: string, userId: string): Promise<void> {
  await api(`/v1/parties/${partyId}/members/${userId}/with-me`, { method: "POST" });
  await refreshLiveParty(partyId).catch(() => undefined);
}

const AWAKE_EVERY_MS = 10 * 60_000;
let awakeSaidAt = 0;
/** N-29: opening the app during a night I am at tells the crew I am fine, without a word. */
export function sayAwake(): void {
  const now = Date.now();
  const party = currentParty(useCrewData.getState().parties, now);
  // Never on my behalf before I showed up: an older server takes any word for an arrival.
  if (!party?.myArrivedAt || now - awakeSaidAt < AWAKE_EVERY_MS) return;
  awakeSaidAt = now;
  void api(`/v1/parties/${party.id}/status`, { method: "POST", body: { awake: true } }).catch(() => {
    awakeSaidAt = 0;
  });
}

/** N-25: the hour someone still out is left alone for, and by which the server keeps the party open. */
const STILL_OUT_MS = 3_600_000;
/** Until when each party's "are you home?" stays away, after "still out". */
export const useStillOut = create<Record<string, number>>(() => ({}));

export async function sayStillOut(partyId: string): Promise<void> {
  await api(`/v1/parties/${partyId}/status`, { method: "POST", body: { stillOut: true } });
  const until = Date.now() + STILL_OUT_MS;
  useStillOut.setState({ [partyId]: until });
  await refreshParties().catch(() => undefined);
  // An older server takes the answer and leaves the party over: the phone asks again by itself.
  const party = useCrewData.getState().parties.find((p) => p.id === partyId);
  if (party && !isLiveForMe(party, Date.now())) await scheduleHomeCheck({ ...party, endsAt: until }).catch(() => undefined);
}

/** N-29: the creator or an admin changes how long a silence lasts before the party is told. */
export async function setQuietAfter(partyId: string, quietAfterMinutes: number): Promise<void> {
  await api(`/v1/parties/${partyId}/settings`, { method: "PATCH", body: { quietAfterMinutes } });
  patchParty(partyId, { quietAfterMinutes });
  await refreshParties().catch(() => undefined);
}

/** ADP-06: the admin deletes the crew for everyone. */
export async function deleteCrew(crewId: string): Promise<void> {
  await api(`/v1/crews/${crewId}`, { method: "DELETE" });
  dropCrew(crewId);
  await Promise.allSettled([refreshCrews(), refreshParties()]);
}

/** QOL-16: how this crew's nights usually go. */
export interface CrewHabits {
  nights: number;
  /** Minutes after midnight of the start day; past 24 h means after midnight. */
  endMinutes: number | null;
  venue: { id: string; name: string } | null;
  friends: { userId: string; name: string }[];
}

export const fetchHabits = (crewId: string) => api<CrewHabits>(`/v1/crews/${crewId}/habits`);

/** N-25: I said I am home, during the party I am at or after the one that just ended. */
export function useAmHome(): boolean {
  const parties = useCrewData((state) => state.parties);
  const live = useCrewData((state) => state.live);
  const now = Date.now();
  const party = currentParty(parties, now) ?? endedParty(parties, now);
  return party !== null && homeSafeAtOf(party.id, live) !== null;
}

/** N-25: the night I was at that ended in the last hours, while someone may still be on the way home. */
export function useEndedParty(now: number): Party | null {
  const parties = useCrewData((state) => state.parties);
  return useMemo(() => endedParty(parties, now), [parties, now]);
}

export async function closeParty(partyId: string): Promise<void> {
  await api(`/v1/parties/${partyId}/close`, { method: "POST" });
  patchParty(partyId, { closedAt: Date.now(), live: false });
  await refreshParties().catch(() => undefined);
}

/** O-40: closed by mistake. The server allows it for a while, before the planned end. */
export async function reopenParty(partyId: string): Promise<void> {
  await api(`/v1/parties/${partyId}/reopen`, { method: "POST" });
  patchParty(partyId, { closedAt: null, live: true });
  await refreshParties().catch(() => planHomeCheck());
}

/** A party not started yet takes place at another time. */
export async function moveParty(partyId: string, times: { startsAt: number; endsAt: number }): Promise<void> {
  await api(`/v1/parties/${partyId}/settings`, { method: "PATCH", body: times });
  patchParty(partyId, times);
  await refreshParties().catch(() => undefined);
}

/** A party not started yet is called off, for everyone. */
export async function cancelParty(partyId: string): Promise<void> {
  await api(`/v1/parties/${partyId}`, { method: "DELETE" });
  useCrewData.setState((state) => ({ parties: state.parties.filter((p) => p.id !== partyId) }));
  void cancelHomeCheck(partyId).catch(() => undefined);
  await refreshParties().catch(() => undefined);
}

providePartyNow(() => {
  const now = Date.now();
  const { parties, live } = useCrewData.getState();
  const on = currentParty(parties, now);
  const party = on ?? endedParty(parties, now);
  return party && { id: party.id, liveSince: eveningStart(on), homeSafeAt: homeSafeAtOf(party.id, live) };
});

/** The party the user is in right now, if any (HUB-01 opens on it). */
export function useLiveParty(): { party: Party; live: LiveParty | undefined } | null {
  const parties = useCrewData((state) => state.parties);
  const liveMap = useCrewData((state) => state.live);
  const party = currentParty(parties, Date.now());
  const partyLive = party ? liveMap[party.id] : undefined;
  // Same object while nothing changed, so effects that depend on it do not refetch on every render.
  return useMemo(() => (party ? { party, live: partyLive } : null), [party, partyLive]);
}

/** <ai_features>: the crew admin turns AI drafts on or off for the whole crew. */
export async function setCrewAi(crewId: string, aiEnabled: boolean): Promise<void> {
  const patch = (on: boolean) => useCrewData.setState((state) => ({ crews: state.crews.map((c) => (c.id === crewId ? { ...c, aiEnabled: on } : c)) }));
  patch(aiEnabled);
  try {
    await api(`/v1/crews/${crewId}/settings`, { method: "PATCH", body: { aiEnabled } });
  } catch (error) {
    patch(!aiEnabled);
    throw error;
  }
}

/** COM-04: the crew admin lets the crew's name appear on members' public profiles. */
export async function setCrewPublicName(crewId: string, publicName: boolean): Promise<void> {
  const patch = (on: boolean) => useCrewData.setState((state) => ({ crews: state.crews.map((c) => (c.id === crewId ? { ...c, publicName: on } : c)) }));
  patch(publicName);
  try {
    await api(`/v1/crews/${crewId}/settings`, { method: "PATCH", body: { publicName } });
  } catch (error) {
    patch(!publicName);
    throw error;
  }
}

/** RANK-08: the crew admin switches the drinking leaderboard on or off for everyone. */
export async function setCrewLeaderboard(crewId: string, leaderboardEnabled: boolean): Promise<void> {
  const patch = (enabled: boolean) =>
    useCrewData.setState((state) => ({ crews: state.crews.map((c) => (c.id === crewId ? { ...c, leaderboardEnabled: enabled } : c)) }));
  patch(leaderboardEnabled);
  try {
    await api(`/v1/crews/${crewId}/settings`, { method: "PATCH", body: { leaderboardEnabled } });
  } catch (error) {
    patch(!leaderboardEnabled);
    throw error;
  }
}

/** A public crew as the listing shows it: never who is in it, only how many. */
export interface OpenCrew {
  id: string;
  name: string;
  category: CrewCategory | null;
  city: string | null;
  description: string;
  members: number;
}

/**
 * Public crews on a server, by name, city or description, optionally of one category. Signed in,
 * the session's server (minus my crews); before signing up, the server picked on the Crew tab.
 */
export function fetchOpenCrews(q: string, category: CrewCategory | null = null, server?: string): Promise<{ crews: OpenCrew[] }> {
  const query = [`q=${encodeURIComponent(q)}`, ...(category ? [`category=${category}`] : [])].join("&");
  const path = `/v1/crews/open?${query}`;
  return server ? api(path, { baseUrl: server, token: null }) : api(path);
}

export async function joinOpenCrew(crewId: string): Promise<void> {
  await api(`/v1/crews/${crewId}/join`, { method: "POST" });
  await refreshCrews().catch(() => undefined);
}

/** Admin only: what the crew is, whether anyone on the server may find and join it, and its public details. */
export async function updateCrew(
  crewId: string,
  change: { kind?: CrewKind; open?: boolean; description?: string; category?: CrewCategory | null; city?: string | null },
): Promise<void> {
  await api(`/v1/crews/${crewId}/settings`, { method: "PATCH", body: change });
  useCrewData.setState((state) => ({ crews: state.crews.map((c) => (c.id === crewId ? { ...c, ...change } : c)) }));
}
