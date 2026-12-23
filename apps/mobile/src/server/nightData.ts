import { api } from "./api";
import { refreshLiveParty } from "./crewData";
import { newId } from "@/state/store";

// N-41 to N-43: secret missions, bets and the plan of a party. The server deals, counts and settles;
// the phone only shows its own part.

export interface MissionPlayerView {
  userId: string;
  name: string;
  hits: number;
  outAt: number | null;
  outBy: string | null;
}

export interface MissionRound {
  id: string;
  status: "lobby" | "on" | "over";
  createdBy: string | null;
  startedAt: number | null;
  endedAt: number | null;
  winnerId: string | null;
  players: MissionPlayerView[];
  me: {
    target: { userId: string; name: string } | null;
    /** 1 to MISSION_COUNT, as `night.missions.list` numbers them. */
    mission: number | null;
    swapped: boolean;
    claimedAt: number | null;
    /** Someone says they completed their mission on me: only my answer counts. */
    caughtBy: { userId: string; name: string; mission: number | null } | null;
  } | null;
}

export type MissionAction = { action: "join" | "leave" | "start" | "claim" | "unclaim" | "swap" | "stop" } | { action: "answer"; caught: boolean };

export const fetchMissions = (partyId: string) => api<{ round: MissionRound | null }>(`/v1/parties/${partyId}/missions`);

export async function openMissions(partyId: string): Promise<{ round: MissionRound | null }> {
  await api(`/v1/parties/${partyId}/missions`, { method: "POST", body: { id: newId() } });
  return fetchMissions(partyId);
}

export const missionAction = (roundId: string, body: MissionAction) => api<{ round: MissionRound | null }>(`/v1/missions/${roundId}`, { method: "POST", body: { ...body } });

export interface Bet {
  id: string;
  createdBy: string | null;
  question: string;
  stake: number;
  createdAt: number;
  closesAt: number | null;
  outcome: boolean | null;
  settledAt: number | null;
  picks: { userId: string; name: string; side: boolean }[];
  calls: { yes: number; no: number };
  myCall: boolean | null;
}

export type BetWindow = 15 | 60 | 180 | null;

export const fetchBets = (partyId: string) => api<{ bets: Bet[]; serverTime: number }>(`/v1/parties/${partyId}/bets`);

/** One id per form: sent again after a lost answer, it is the same bet. */
export const createBet = (partyId: string, bet: { id: string; question: string; stake: number; closesInMinutes: BetWindow }) => api(`/v1/parties/${partyId}/bets`, { method: "POST", body: bet });

export const betAction = (betId: string, body: { action: "pick"; side: boolean } | { action: "call"; outcome: boolean } | { action: "cancel" }) => api(`/v1/bets/${betId}`, { method: "POST", body: { ...body } });

export async function addStop(partyId: string, stop: { id: string; name: string; at: number }): Promise<void> {
  await api(`/v1/parties/${partyId}/stops`, { method: "POST", body: stop });
  await refreshLiveParty(partyId).catch(() => undefined);
}

export async function stopAction(partyId: string, stopId: string, body: { action: "edit"; name: string; at: number } | { action: "move" | "stay" | "remove" }): Promise<void> {
  await api(`/v1/stops/${stopId}`, { method: "POST", body: { ...body } });
  await refreshLiveParty(partyId).catch(() => undefined);
}
