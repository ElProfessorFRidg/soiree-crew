import { pickOne, shuffle, type Random } from "./random";

/** N-41: how many missions every catalogue writes (missions.list.m1 to mN), and what a round needs. */
export const MISSION_COUNT = 40;
export const MISSION_MIN_PLAYERS = 3;
export const MISSION_MAX_PLAYERS = 40;

const ALL = Array.from({ length: MISSION_COUNT }, (_, i) => i + 1);

export interface MissionPlayer {
  userId: string;
  targetId: string | null;
  /** 1 to MISSION_COUNT. */
  mission: number | null;
  /** One other mission per target, for the ones that cannot be done here. */
  swapped: boolean;
  hits: number;
  outAt: number | null;
  /** Who caught them; null when they left by themselves. */
  outBy: string | null;
  /** When they said their target fell for it; the target answers. */
  claimAt: number | null;
}

export const huntersLeft = (players: readonly MissionPlayer[]): MissionPlayer[] => players.filter((p) => p.outAt === null);

/** One ring: everyone hunts one person and is hunted by one person, never each other from three players on. */
export function dealMissions(userIds: readonly string[], rng: Random): MissionPlayer[] {
  const ring = shuffle(rng, userIds);
  const missions = shuffle(rng, ALL);
  return ring.map((userId, i) => ({
    userId,
    targetId: ring[(i + 1) % ring.length]!,
    mission: missions[i % missions.length]!,
    swapped: false,
    hits: 0,
    outAt: null,
    outBy: null,
    claimAt: null,
  }));
}

/**
 * Someone is out: whoever hunted them takes over their target and their mission, so the ring stays
 * whole. `by` is the hunter when the target admits it, and then it counts as a hit.
 */
export function takeOut(players: readonly MissionPlayer[], goneId: string, at: number, by: string | null): MissionPlayer[] {
  const gone = players.find((p) => p.userId === goneId && p.outAt === null);
  if (!gone) return [...players];
  return players.map((p) => {
    if (p === gone) return { ...p, targetId: null, mission: null, claimAt: null, outAt: at, outBy: by };
    if (p.outAt !== null || p.targetId !== goneId) return p;
    const last = gone.targetId === p.userId;
    return { ...p, targetId: last ? null : gone.targetId, mission: last ? null : gone.mission, swapped: false, claimAt: null, hits: p.hits + (by === p.userId ? 1 : 0) };
  });
}

/**
 * An erased account leaves a hole: someone hunts nobody that exists, someone is hunted by nobody. The
 * loose ends are tied to each other, so everyone still in hunts one person in a single ring.
 */
export function mendRing(players: readonly MissionPlayer[]): MissionPlayer[] {
  const left = huntersLeft(players);
  const ids = new Set(left.map((p) => p.userId));
  const hunted = new Set(left.map((p) => p.targetId));
  const starts = left.filter((p) => !hunted.has(p.userId));
  if (!starts.length || left.length < 2) return [...players];
  const next = new Map<string, string>();
  starts.forEach((start, i) => {
    let end = start;
    while (end.targetId !== null && ids.has(end.targetId)) end = left.find((p) => p.userId === end.targetId)!;
    next.set(end.userId, starts[(i + 1) % starts.length]!.userId);
  });
  return players.map((p) => (next.has(p.userId) ? { ...p, targetId: next.get(p.userId)!, claimAt: null } : p));
}

/** Another mission than the ones in play, when there is one. */
export function otherMission(players: readonly MissionPlayer[], current: number | null, rng: Random): number {
  const taken = new Set(huntersLeft(players).map((p) => p.mission));
  const free = ALL.filter((m) => !taken.has(m) && m !== current);
  const from = free.length ? free : ALL.filter((m) => m !== current);
  return pickOne(rng, from);
}

/** Who wins when the night stops the round: the most hits, and nobody on a tie or without a single hit. */
export function mostHits(players: readonly MissionPlayer[]): string | null {
  const best = Math.max(0, ...players.map((p) => p.hits));
  const ahead = players.filter((p) => p.hits === best);
  return best > 0 && ahead.length === 1 ? ahead[0]!.userId : null;
}
