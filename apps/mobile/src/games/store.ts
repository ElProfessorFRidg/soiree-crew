import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { gameById, type GameId, type GameLevel, type Player } from "@crew/games";
import { avatarColor } from "@crew/design-tokens";
import { newId } from "@/state/store";
import { distinctName } from "@/crew/names";
import { guestId, seatsFor, waitingAfter, type TableNight } from "./table";

/** A player at the table. Guests have no account; crew members keep their crew id for the live BAC check. */
export interface TablePlayer {
  id: string;
  name: string;
  noAlcohol: boolean;
  guest: boolean;
  crewMemberId: string | null;
  /** True while "no alcohol" comes from driving tonight; false once someone chose by hand. */
  auto?: boolean;
  /** Added by hand: being home already does not take them off the table (the after-party is at theirs). */
  added?: boolean;
}

export type TimerSeconds = 0 | 30 | 60;

export interface GameSettings {
  level: GameLevel;
  timerSeconds: TimerSeconds;
}

export interface GameSession {
  id: string;
  gameId: GameId;
  level: GameLevel;
  timerSeconds: TimerSeconds;
  players: TablePlayer[];
  /** Ids of those at the table without a seat in this game, longest wait first. */
  waiting?: string[];
  startedAt: number;
}

/** What the end of a game asks for the next one. */
export interface NextGame {
  /** Who plays, when the game has fewer seats than the table. */
  seats?: readonly string[];
  /** Left during the last game: not dealt in again without being asked. */
  gone?: ReadonlySet<string>;
}

interface GamesState {
  table: TablePlayer[];
  night: TableNight | null;
  guests: string[];
  settings: Partial<Record<GameId, GameSettings>>;
  /** Length of finished games, newest last, for the computed "usually N min" line (O-44). */
  durations: Partial<Record<GameId, number[]>>;
  session: GameSession | null;
  /** N-24: hall of fame on this phone: wins by player name and the best record, per game. */
  hall: Partial<Record<GameId, HallEntry>>;
  /** O-48: games opened by the friends unlock stay open, even if someone leaves a crew later. */
  unlocked?: GameId[];
}

export interface HallEntry {
  played: number;
  wins: Record<string, number>;
  record: { key: string; name: string; count: number; at: number } | null;
}

const KEPT_DURATIONS = 12;
export const DEFAULT_SETTINGS: GameSettings = { level: "normal", timerSeconds: 0 };

/** Per-game settings survive between nights, the table lasts an evening (table.ts); nothing here leaves the phone. */
export const useGamesStore = create<GamesState>()(
  persist((): GamesState => ({ table: [], night: null, guests: [], settings: {}, durations: {}, session: null, hall: {}, unlocked: [] }), {
    name: "games-v1",
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

// QOL-11: the same rule as everywhere else in the app (crew/names.ts).
export { distinctName } from "@/crew/names";

/** Someone arranged the table by hand: from now on, and until the evening is over, it is theirs. */
const byHand = (s: GamesState, table: TablePlayer[]) => ({ table, night: s.night && { ...s.night, touched: true } });

export function addTablePlayer(name: string, crewMemberId: string | null = null): TablePlayer | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const table = useGamesStore.getState().table;
  if (crewMemberId && table.some((p) => p.crewMemberId === crewMemberId)) return null;
  const player: TablePlayer = {
    // A crew member keeps their own id: their face and their colour follow them into the game.
    id: crewMemberId ?? guestId(table, newId, avatarColor),
    name: distinctName(trimmed, table.map((p) => p.name)),
    noAlcohol: false,
    guest: crewMemberId === null,
    crewMemberId,
    added: true,
  };
  useGamesStore.setState((s) => ({ ...byHand(s, [...table, player]), guests: s.guests.filter((g) => g !== trimmed) }));
  return player;
}

export function removeTablePlayer(id: string): void {
  useGamesStore.setState((s) => byHand(s, s.table.filter((p) => p.id !== id)));
}

export function moveTablePlayer(id: string, delta: -1 | 1): void {
  useGamesStore.setState((s) => {
    const index = s.table.findIndex((p) => p.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= s.table.length) return {};
    const table = [...s.table];
    [table[index], table[target]] = [table[target] as TablePlayer, table[index] as TablePlayer];
    return byHand(s, table);
  });
}

export function setNoAlcohol(id: string, noAlcohol: boolean): void {
  useGamesStore.setState((s) => byHand(s, s.table.map((p) => (p.id === id ? { ...p, noAlcohol, auto: false } : p))));
}

export function setGameSettings(gameId: GameId, patch: Partial<GameSettings>): void {
  useGamesStore.setState((s) => ({ settings: { ...s.settings, [gameId]: { ...DEFAULT_SETTINGS, ...s.settings[gameId], ...patch } } }));
}

/** Null when too few people are left: the game's sheet says how many are missing. */
export function startSession(gameId: GameId, next: NextGame = {}): GameSession | null {
  const { table, settings, session: last } = useGamesStore.getState();
  const game = gameById(gameId);
  const here = table.filter((p) => !next.gone?.has(p.id));
  const players = seatsFor(here, game.maxPlayers, next.seats);
  if (players.length < game.minPlayers) return null;
  const chosen = { ...DEFAULT_SETTINGS, ...settings[gameId] };
  const session: GameSession = { id: newId(), gameId, level: chosen.level, timerSeconds: chosen.timerSeconds, players, waiting: waitingAfter(here, players, last?.gameId === gameId ? last : null), startedAt: Date.now() };
  useGamesStore.setState((s) => ({ session, ...byHand(s, s.table) }));
  return session;
}

export function recordDuration(gameId: GameId, ms: number): void {
  if (ms < 30_000) return;
  useGamesStore.setState((s) => ({ durations: { ...s.durations, [gameId]: [...(s.durations[gameId] ?? []), ms].slice(-KEPT_DURATIONS) } }));
}

export function toEnginePlayer(player: TablePlayer): Player {
  return { id: player.id, name: player.name, noAlcohol: player.noAlcohol };
}

/** N-24: a finished game on this phone: its winner, if one player won alone, and a higher record replaces the old one. */
export function recordResult(
  gameId: GameId,
  winner: string | null,
  record: { key: string; name: string; count: number } | null,
): void {
  useGamesStore.setState((s) => {
    const entry: HallEntry = s.hall?.[gameId] ?? { played: 0, wins: {}, record: null };
    const wins = winner ? { ...entry.wins, [winner]: (entry.wins[winner] ?? 0) + 1 } : entry.wins;
    const best = record && (!entry.record || record.count > entry.record.count) ? { ...record, at: Date.now() } : entry.record;
    return { hall: { ...s.hall, [gameId]: { played: entry.played + 1, wins, record: best } } };
  });
}
