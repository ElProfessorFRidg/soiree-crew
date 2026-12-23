import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { GameId } from "@crew/games";
import { api, ApiError } from "./api";
import { useSession } from "./session";

/** What the phone reports at the end of a game (TER-02, N-24). The server picks the winner and the venue. */
export interface GameResultPayload {
  id: string;
  crewId: string;
  partyId: string | null;
  gameId: GameId;
  playedAt: number;
  members: { userId: string; penalties: number }[];
  guests: number[];
  record: { key: string; userId: string; count: number } | null;
}

export interface GameResultAnswer {
  id: string;
  winnerId: string | null;
  venueId: string | null;
  takeover: { bossId: string | null; takenFrom: string | null } | null;
}

/** PROF-02 games: the winner of a finished game, when the winner has an account at the table. */
export interface GameWinPayload {
  id: string;
  gameId: string;
  winnerId: string;
  accountIds: string[];
  players: number;
}

interface PendingState {
  /** Results not accepted yet: a game ending in a basement bar is sent when the network is back. */
  queue: (GameResultPayload & { attempts: number })[];
  /** Wins for the profiles, waiting the same way. */
  wins: (GameWinPayload & { attempts: number })[];
}

const MAX_ATTEMPTS = 8;

export const usePendingGames = create<PendingState>()(
  persist((): PendingState => ({ queue: [], wins: [] }), { name: "game-results-v1", storage: createJSONStorage(() => AsyncStorage) }),
);

/** Who waits for the answer to which result. A result can leave with a later one, or be sent after its screen is gone. */
const answers = new Map<string, (answer: GameResultAnswer) => void>();

/** Queues a finished game and tries to send it right away. Never throws: the end screen never waits. */
export function reportGameResult(result: GameResultPayload, onAnswer?: (answer: GameResultAnswer) => void): void {
  if (!useSession.getState().session) return;
  usePendingGames.setState((s) => ({ queue: [...s.queue.filter((r) => r.id !== result.id), { ...result, attempts: 0 }] }));
  if (onAnswer) answers.set(result.id, onAnswer);
  void flushGameResults();
}

/** Queues a win for the profiles, sent with the results. */
export function reportGameWin(win: GameWinPayload): void {
  if (!useSession.getState().session) return;
  usePendingGames.setState((s) => ({ wins: [...s.wins, { ...win, attempts: 0 }] }));
  void flushGameResults();
}

let running = false;

/** The server will never take it: sending it again changes nothing. */
const isRefused = (error: unknown) => error instanceof ApiError && error.failure.kind === "http" && error.failure.status < 500 && error.failure.status !== 429;

/** Nobody answered. That says nothing about the item, so a night without network never uses up its attempts. */
const isUnreachable = (error: unknown) => error instanceof ApiError && error.failure.kind !== "http";

/** Sends one list, oldest first; a refusal (4xx) drops the item, any other failure keeps it and stops here. */
async function drain<K extends "queue" | "wins">(key: K, send: (item: PendingState[K][number]) => Promise<void>): Promise<void> {
  for (;;) {
    const next = usePendingGames.getState()[key][0];
    if (!next) return;
    const update = (change: (item: PendingState[K][number]) => PendingState[K][number][]) =>
      usePendingGames.setState((s) => ({ [key]: s[key].flatMap((item) => (item.id === next.id ? change(item) : [item])) }) as Partial<PendingState>);
    try {
      await send(next);
      update(() => []);
    } catch (error) {
      if (isUnreachable(error)) return;
      if (isRefused(error) || next.attempts + 1 >= MAX_ATTEMPTS) {
        update(() => []);
        continue;
      }
      update((item) => [{ ...item, attempts: item.attempts + 1 }]);
      return;
    }
  }
}

/** Sends the finished games and wins still waiting. */
export async function flushGameResults(): Promise<void> {
  if (running || !useSession.getState().session) return;
  running = true;
  try {
    await drain("queue", async ({ attempts: _attempts, ...body }) => {
      const answer = await api<GameResultAnswer>("/v1/games/results", { method: "POST", body });
      answers.get(body.id)?.(answer);
      answers.delete(body.id);
    });
    await drain("wins", async ({ attempts: _attempts, ...body }) => {
      await api("/v1/games/wins", { method: "POST", body });
    });
  } finally {
    running = false;
  }
}

export interface CrewHall {
  games: {
    gameId: string;
    played: number;
    wins: { userId: string; name: string; wins: number }[];
    record: { key: string; userId: string; name: string; count: number; at: number } | null;
  }[];
  top: { userId: string; name: string; wins: number }[];
}

/** N-24: the crew's hall of fame, shared by everyone in it. */
export function fetchCrewHall(crewId: string): Promise<CrewHall> {
  return api(`/v1/crews/${crewId}/games/hall`);
}
