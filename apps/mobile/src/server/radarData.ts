import { create } from "zustand";
import { api } from "./api";
import { sessionStillCurrent, useSession } from "./session";

export type NightStatus = "going_out" | "maybe" | "home" | "unavailable";

export interface Radar {
  tonight: string;
  nights: string[];
  members: { userId: string; name: string }[];
  statuses: { userId: string; night: string; status: NightStatus; fromMinute: number | null; toMinute: number | null; place: string; /** The party a yes comes from, when nothing was set by hand. */ partyId?: string }[];
  calls: { id: string; userId: string; note: string; partyId: string | null; at: number; replies: { userId: string; reply: "in" | "maybe" | "no" }[] }[];
}

export interface SosAlert {
  id: string;
  userId: string;
  name: string;
  at: number;
  location: { lat: number; lng: number; accuracy: number } | null;
}

interface RadarState {
  byCrew: Record<string, Radar>;
  sos: SosAlert[];
  /** N-28: my own alerts still open, which I can call off. */
  mine: { id: string; at: number }[];
}

export const useRadar = create<RadarState>(() => ({ byCrew: {}, sos: [], mine: [] }));

export async function refreshRadar(crewId: string): Promise<void> {
  const requestSession = useSession.getState().session;
  const radar = await api<Radar>(`/v1/crews/${crewId}/radar`);
  if (!sessionStillCurrent(requestSession)) return;
  useRadar.setState((state) => ({ byCrew: { ...state.byCrew, [crewId]: radar } }));
}

/**
 * N-01: when and where, for going out (or maybe). Minutes count from midnight of the night's date
 * and go past 24 h after midnight; the server drops them for staying in.
 */
export interface StatusDetails {
  fromMinute: number | null;
  toMinute: number | null;
  place: string;
}

const NO_DETAILS: StatusDetails = { fromMinute: null, toMinute: null, place: "" };

/** Staying in takes my call back with it, unless it already became a party; the server does the same. */
const withoutMyCalls = (radar: Radar, night: string, me: string): Radar["calls"] => (night === radar.tonight ? radar.calls.filter((c) => c.userId !== me || c.partyId) : radar.calls);

/** Optimistic status change, for tonight or another night of the week: the tile flips at once and comes back if the server refuses. */
export async function setNightStatus(crewId: string, night: string, status: NightStatus, me: string, details: StatusDetails = NO_DETAILS): Promise<void> {
  const requestSession = useSession.getState().session;
  const out = status === "going_out" || status === "maybe";
  const kept = out ? details : NO_DETAILS;
  // A status is the same for every crew: each board shows it at once.
  const before = useRadar.getState().byCrew;
  const byCrew = Object.fromEntries(
    Object.entries(before).map(([id, radar]) => [
      id,
      radar.nights.includes(night)
        ? {
            ...radar,
            statuses: [...radar.statuses.filter((s) => !(s.userId === me && s.night === night)), { userId: me, night, status, ...kept }],
            calls: out ? radar.calls : withoutMyCalls(radar, night, me),
          }
        : radar,
    ]),
  );
  useRadar.setState({ byCrew });
  try {
    await api("/v1/status", { method: "PUT", body: { night, status, ...kept, place: kept.place.trim() || undefined } });
  } catch (error) {
    if (sessionStillCurrent(requestSession)) useRadar.setState({ byCrew: before });
    throw error;
  } finally {
    if (sessionStillCurrent(requestSession)) void refreshRadar(crewId).catch(() => undefined);
  }
}

export async function clearNightStatus(crewId: string, night: string, me: string): Promise<void> {
  const requestSession = useSession.getState().session;
  const before = useRadar.getState().byCrew;
  useRadar.setState({
    byCrew: Object.fromEntries(Object.entries(before).map(([id, radar]) => [id, { ...radar, statuses: radar.statuses.filter((s) => !(s.userId === me && s.night === night)), calls: withoutMyCalls(radar, night, me) }])),
  });
  try {
    await api(`/v1/status/${night}`, { method: "DELETE" });
  } catch (error) {
    if (sessionStillCurrent(requestSession)) useRadar.setState({ byCrew: before });
    throw error;
  }
}

/** `id` names the call, not the try: sent again after a lost answer, it is still one call. */
export async function callCrew(crewId: string, input: { id: string; note: string }): Promise<void> {
  await api(`/v1/crews/${crewId}/out-calls`, { method: "POST", body: input });
  await refreshRadar(crewId).catch(() => undefined);
}

export async function replyToCall(crewId: string, callId: string, reply: "in" | "maybe" | "no"): Promise<void> {
  await api(`/v1/out-calls/${callId}/reply`, { method: "POST", body: { reply } });
  await refreshRadar(crewId).catch(() => undefined);
}

export function linkCallToParty(callId: string, partyId: string): Promise<unknown> {
  return api(`/v1/out-calls/${callId}/party`, { method: "POST", body: { partyId } });
}

export async function refreshSos(): Promise<void> {
  const requestSession = useSession.getState().session;
  const { alerts, mine } = await api<{ alerts: SosAlert[]; mine?: { id: string; at: number }[] }>("/v1/sos");
  if (!sessionStillCurrent(requestSession)) return;
  useRadar.setState({ sos: alerts, mine: mine ?? [] });
}

/** `id` names the alert, not the try: the server creates it once however many times it arrives. */
export async function sendSos(input: { id: string; partyId?: string; location?: { lat: number; lng: number; accuracy: number } }): Promise<{ ids: string[]; reached?: string[] }> {
  const requestSession = useSession.getState().session;
  // "reached": the names of the people told. Missing on a server from before SOS named them.
  const answer = await api<{ ids: string[]; reached?: string[] }>("/v1/sos", { method: "POST", body: input });
  const { ids } = answer;
  if (!sessionStillCurrent(requestSession)) return answer;
  const at = Date.now();
  useRadar.setState((state) => ({ mine: [...ids.map((id) => ({ id, at })), ...state.mine.filter((alert) => !ids.includes(alert.id))] }));
  return answer;
}

/** N-28: the sender calls off every alert they sent; the crew's banners go at once. */
export async function cancelMySos(): Promise<void> {
  const requestSession = useSession.getState().session;
  const { mine } = useRadar.getState();
  await Promise.all(mine.map((alert) => api(`/v1/sos/${alert.id}/resolve`, { method: "POST" })));
  if (!sessionStillCurrent(requestSession)) return;
  useRadar.setState({ mine: [] });
  await refreshSos().catch(() => undefined);
}

export async function resolveSos(id: string): Promise<void> {
  const requestSession = useSession.getState().session;
  await api(`/v1/sos/${id}/resolve`, { method: "POST" });
  if (!sessionStillCurrent(requestSession)) return;
  useRadar.setState((state) => ({ sos: state.sos.filter((alert) => alert.id !== id) }));
  await refreshSos().catch(() => undefined);
}
