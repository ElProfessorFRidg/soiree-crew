import type { Split } from "@crew/money";
import type { DrinkKind } from "@/drinks/presets";
import { api } from "./api";

export interface PoolSummary {
  id: string;
  name: string;
  currency: string;
  partyId: string | null;
  myBalance: number;
  members: number;
  /** Last expense or repayment. Missing on older servers. */
  lastAt?: number;
}

/** A pool of a crew I left, still open for me. */
export interface FormerPool extends PoolSummary {
  crewName: string;
}

export interface PoolExpense {
  id: string;
  payerId: string;
  /** In the expense's own currency. */
  amount: number;
  currency: string;
  /** N-19: the same amount in the pool's currency, when it was paid in another one. */
  poolAmount?: number | null;
  rate?: string | null;
  description: string;
  split: Split;
  at: number;
  createdBy?: string;
  party?: { id: string; name: string; kind: "party" | "trip" } | null;
  venue?: { id: string; name: string } | null;
  /** Signed link, valid an hour, handed to pool members only. */
  receiptUrl?: string | null;
}

export interface PoolDetail {
  pool: { id: string; crewId?: string; name: string; currency: string; partyId: string | null };
  members: { userId: string; name: string; addedAt?: number | null; left?: boolean; payment: { iban?: string; link?: string } | null }[];
  expenses: PoolExpense[];
  repayments: { id: string; fromId: string; toId: string; amount: number; currency: string; at: number }[];
  settlement: { currency: string; balance: Record<string, number>; transfers: { fromId: string; toId: string; amount: number }[] }[];
}

export interface RoundSummary {
  id: string;
  payerId: string;
  amount: number;
  currency: string;
  memberIds: string[];
  confirmedIds?: string[];
  at: number;
  /** What I owe for it and what it added to my night. Missing on older servers. */
  share?: number | null;
  drink?: { presetId: string; kind: DrinkKind; volumeMl: number; abv: number; name: string | null } | null;
}

export interface RoundPerson {
  userId: string;
  name: string;
  /** Gave a sign of life tonight, and drives: missing on older servers, which only list who said yes. */
  seen?: boolean;
  driver?: boolean;
}

export interface RoundsState {
  rounds: RoundSummary[];
  present: RoundPerson[];
  nextPayerId: string | null;
  /** Where the expense goes: its currency is the only one a round can be paid in. */
  pool?: { id: string; currency: string } | null;
}

export function fetchPools(crewId: string): Promise<{ pools: PoolSummary[]; former?: FormerPool[] }> {
  return api(`/v1/crews/${crewId}/pools`);
}

/** Without a crew, what is still open in the ones I left. */
export function fetchFormerPools(): Promise<{ former: FormerPool[] }> {
  return api("/v1/me/former-pools");
}

export function fetchPool(poolId: string): Promise<PoolDetail> {
  return api(`/v1/pools/${poolId}`);
}

/** Every `id` below is given by the form and reused on a retry: the server records it once. */
export function createPool(crewId: string, input: { id: string; name: string; currency: string; memberIds: string[]; partyId?: string }): Promise<unknown> {
  return api(`/v1/crews/${crewId}/pools`, { method: "POST", body: input });
}

export interface NewExpense {
  payerId: string;
  amount: number;
  currency: string;
  description: string;
  split: Split;
  /** N-19: 1 unit of `currency` in the pool's currency, as typed; required when they differ. */
  rate?: string;
  partyId?: string;
  venueId?: string;
}

export function addExpense(poolId: string, id: string, input: NewExpense): Promise<unknown> {
  return api(`/v1/pools/${poolId}/expenses`, { method: "POST", body: { id, ...input } });
}

/** N-19: the receipt photo, already re-encoded as JPEG by the phone (base64). */
export function uploadReceipt(poolId: string, expenseId: string, data: string): Promise<unknown> {
  return api(`/v1/pools/${poolId}/expenses/${expenseId}/receipt`, { method: "PUT", body: { data } });
}

/** O-70: brings crew members into an existing pool. */
export function addPoolMembers(poolId: string, userIds: string[]): Promise<{ added: number }> {
  return api(`/v1/pools/${poolId}/members`, { method: "POST", body: { userIds } });
}

/** N-20: my share of tonight's expenses so far, per currency. */
export function fetchPartySpend(partyId: string): Promise<{ spent: { currency: string; amount: number }[] }> {
  return api(`/v1/parties/${partyId}/spend`);
}

export function deleteExpense(poolId: string, expenseId: string): Promise<unknown> {
  return api(`/v1/pools/${poolId}/expenses/${expenseId}`, { method: "DELETE" });
}

export function recordRepayment(poolId: string, input: { id: string; fromId: string; toId: string; amount: number; currency: string }): Promise<unknown> {
  return api(`/v1/pools/${poolId}/repayments`, { method: "POST", body: input });
}

export function deleteRepayment(poolId: string, repaymentId: string): Promise<unknown> {
  return api(`/v1/pools/${poolId}/repayments/${repaymentId}`, { method: "DELETE" });
}

export function savePaymentDetails(input: { iban?: string; link?: string }): Promise<unknown> {
  return api("/v1/me/payment", { method: "PUT", body: input });
}

export function fetchRounds(partyId: string): Promise<RoundsState> {
  return api(`/v1/parties/${partyId}/rounds`);
}

export function logRound(
  partyId: string,
  input: { id: string; payerId: string; memberIds: string[]; drink: { presetId: string; kind: string; volumeMl: number; abv: number; name?: string }; amount: number; currency: string; description?: string },
): Promise<unknown> {
  return api(`/v1/parties/${partyId}/rounds`, { method: "POST", body: input });
}

/** N-18: "ok" says I had it, "notMe" takes my drink and my share out. */
export function replyToRound(partyId: string, roundId: string, reply: "ok" | "notMe"): Promise<unknown> {
  return api(`/v1/parties/${partyId}/rounds/${roundId}/reply`, { method: "POST", body: { reply } });
}
