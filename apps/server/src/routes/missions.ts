import { randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  dealMissions,
  huntersLeft,
  mendRing,
  MISSION_MAX_PLAYERS,
  MISSION_MIN_PLAYERS,
  mostHits,
  otherMission,
  takeOut,
  type MissionPlayer,
  type Random,
} from "@crew/games";
import { HttpError, requireUser, type Context } from "../context";
import type { Db } from "../db";
import { notifyMissionClaim, notifyMissionsOpen } from "../notifications/producers";
import { loadPartyForMember } from "./parties";

const HOUR_MS = 3_600_000;
/** A finished round stays on show this long, then the screen offers a new one. */
const SHOWN_AFTER_MS = 12 * HOUR_MS;
/** Whoever is hunted cannot be allowed to work out the draw. */
const rng: Random = { next: () => randomInt(2 ** 32) / 2 ** 32 };

interface RoundRow {
  id: string;
  party_id: string;
  created_by: string | null;
  created_at: number;
  started_at: number | null;
  ended_at: number | null;
  winner_id: string | null;
}

interface PlayerRow {
  user_id: string;
  target_id: string | null;
  mission: number | null;
  swapped: boolean;
  hits: number;
  out_at: number | null;
  out_by: string | null;
  claim_at: number | null;
}

const fromRow = (r: PlayerRow): MissionPlayer => ({ userId: r.user_id, targetId: r.target_id, mission: r.mission, swapped: r.swapped, hits: r.hits, outAt: r.out_at, outBy: r.out_by, claimAt: r.claim_at });

async function playersOf(db: Db, roundId: string): Promise<MissionPlayer[]> {
  return (
    await db.query<PlayerRow>("select user_id, target_id, mission, swapped, hits, out_at, out_by, claim_at from mission_players where round_id = $1 order by joined_at, user_id", [roundId])
  ).map(fromRow);
}

async function save(db: Db, roundId: string, before: readonly MissionPlayer[], after: readonly MissionPlayer[]): Promise<void> {
  for (const p of after) {
    if (before.includes(p)) continue;
    await db.query("update mission_players set target_id = $3, mission = $4, swapped = $5, hits = $6, out_at = $7, out_by = $8, claim_at = $9 where round_id = $1 and user_id = $2", [
      roundId,
      p.userId,
      p.targetId,
      p.mission,
      p.swapped,
      p.hits,
      p.outAt,
      p.outBy,
      p.claimAt,
    ]);
  }
}

async function going(db: Db, partyId: string): Promise<string[]> {
  return (await db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [partyId])).map((m) => m.user_id);
}

/** Someone who is home, said no after all or left the crew is out of the hunt: nobody runs after them for nothing. */
async function gone(db: Db, partyId: string, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const here = new Set(
    (await db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going' and home_safe_at is null", [partyId])).map((m) => m.user_id),
  );
  return ids.filter((id) => !here.has(id));
}

/** Brings a round up to date with the party: people gone, the last one standing, the end of the night. */
async function settle(db: Db, round: RoundRow, now: number): Promise<{ round: RoundRow; players: MissionPlayer[]; changed: boolean }> {
  const before = await playersOf(db, round.id);
  if (round.ended_at !== null) return { round, players: before, changed: false };
  const closedAt = (await db.query<{ closed_at: number | null }>("select closed_at from parties where id = $1", [round.party_id]))[0]?.closed_at ?? null;
  if (round.started_at === null) {
    const left = await gone(db, round.party_id, before.map((p) => p.userId));
    if (left.length) await db.query("delete from mission_players where round_id = $1 and user_id = any($2::uuid[])", [round.id, left]);
    const players = before.filter((p) => !left.includes(p.userId));
    // Nobody waits for a round in a party that is over, or that everyone left.
    if (closedAt !== null || !players.length) {
      await db.query("delete from mission_rounds where id = $1", [round.id]);
      return { round: { ...round, ended_at: now }, players: [], changed: true };
    }
    return { round, players, changed: left.length > 0 };
  }
  // An erased account takes its row with it and leaves its hunter without a target.
  let players = mendRing(before);
  // Once the party is over everybody is home: that ends the round, it does not empty it.
  if (closedAt === null) for (const id of await gone(db, round.party_id, huntersLeft(before).map((p) => p.userId))) players = takeOut(players, id, now, null);
  await save(db, round.id, before, players);
  const left = huntersLeft(players);
  const over = closedAt !== null || left.length <= 1;
  if (!over) return { round, players, changed: players.some((p, i) => p !== before[i]) };
  // The last one standing wins; a round the night cut short goes to whoever is ahead.
  const winner = left.length === 1 ? left[0]!.userId : mostHits(players);
  const endedAt = closedAt ?? now;
  await db.query("update mission_rounds set ended_at = $2, winner_id = $3 where id = $1", [round.id, endedAt, winner]);
  return { round: { ...round, ended_at: endedAt, winner_id: winner }, players, changed: true };
}

const lockRound = async (db: Db, id: string) => (await db.query<RoundRow>("select * from mission_rounds where id = $1 for update", [id]))[0];

/** What one person may see: everyone's score, their own target, and nothing about who hunts whom. */
async function viewFor(ctx: Context, round: RoundRow, players: readonly MissionPlayer[], userId: string) {
  const ids = players.map((p) => p.userId);
  const names = new Map((ids.length ? await ctx.db.query<{ id: string; display_name: string }>("select id, display_name from users where id = any($1::uuid[])", [ids]) : []).map((u) => [u.id, u.display_name]));
  const mine = players.find((p) => p.userId === userId);
  const hunter = mine && mine.outAt === null ? players.find((p) => p.outAt === null && p.targetId === userId && p.claimAt !== null) : undefined;
  const person = (id: string) => ({ userId: id, name: names.get(id) ?? "" });
  return {
    id: round.id,
    status: round.ended_at !== null ? "over" : round.started_at !== null ? "on" : "lobby",
    createdBy: round.created_by,
    startedAt: round.started_at,
    endedAt: round.ended_at,
    winnerId: round.winner_id,
    players: players.map((p) => ({ ...person(p.userId), hits: p.hits, outAt: p.outAt, outBy: p.outBy })),
    me: mine
      ? {
          target: mine.targetId && round.ended_at === null ? person(mine.targetId) : null,
          mission: round.ended_at === null ? mine.mission : null,
          swapped: mine.swapped,
          claimedAt: mine.claimAt,
          caughtBy: hunter && round.ended_at === null ? { ...person(hunter.userId), mission: hunter.mission } : null,
        }
      : null,
  };
}

/** The line the party screen shows, read with the live dashboard. */
export async function missionSummary(ctx: Context, partyId: string, userId: string) {
  const row = (
    await ctx.db.query<{ started_at: number | null; players: number; alive: number; mine: boolean; claimed: boolean }>(
      `select r.started_at, count(p.user_id)::int as players, count(p.user_id) filter (where p.out_at is null)::int as alive,
              coalesce(bool_or(p.user_id = $2 and p.out_at is null), false) as mine,
              coalesce(bool_or(p.target_id = $2 and p.out_at is null and p.claim_at is not null), false) as claimed
       from mission_rounds r left join mission_players p on p.round_id = r.id where r.party_id = $1 and r.ended_at is null group by r.id, r.started_at`,
      [partyId, userId],
    )
  )[0];
  return row ? { status: row.started_at === null ? ("lobby" as const) : ("on" as const), players: row.players, alive: row.alive, mine: row.mine, claimed: row.claimed } : null;
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("start") }),
  /** "Got them": the target answers. */
  z.object({ action: z.literal("claim") }),
  z.object({ action: z.literal("unclaim") }),
  /** By the target: yes I fell for it, or no. */
  z.object({ action: z.literal("answer"), caught: z.boolean() }),
  z.object({ action: z.literal("swap") }),
  z.object({ action: z.literal("stop") }),
]);

export function missionRoutes(app: FastifyInstance, ctx: Context): void {
  const tell = async (partyId: string) => ctx.live.notify(await going(ctx.db, partyId), { type: "party.changed", partyId });

  app.get<{ Params: { id: string } }>("/v1/parties/:id/missions", async (request) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    const now = ctx.now();
    const found = (
      await ctx.db.query<{ id: string }>("select id from mission_rounds where party_id = $1 and (ended_at is null or ended_at > $2) order by (ended_at is null) desc, created_at desc limit 1", [
        party.id,
        now - SHOWN_AFTER_MS,
      ])
    )[0];
    if (!found) return { round: null };
    const state = await ctx.db.transaction(async (tx) => {
      const round = await lockRound(tx, found.id);
      return round ? settle(tx, round, now) : null;
    });
    if (state?.changed) await tell(party.id);
    if (!state?.players.length) return { round: null };
    return { round: await viewFor(ctx, state.round, state.players, user.id) };
  });

  /** Opens a round, with me in it. Two people opening one at once end up in the same. */
  app.post<{ Params: { id: string } }>("/v1/parties/:id/missions", async (request, reply) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.body);
    const now = ctx.now();
    if (party.closed_at !== null) throw new HttpError(409, "party_closed");
    if ((await gone(ctx.db, party.id, [user.id])).length) throw new HttpError(403, "not_going");
    const opened = await ctx.db.transaction(async (tx) => {
      const made = await tx.query("insert into mission_rounds (id, party_id, created_by, created_at) values ($1, $2, $3, $4) on conflict do nothing returning id", [id, party.id, user.id, now]);
      const round = (await tx.query<RoundRow>("select * from mission_rounds where party_id = $1 and ended_at is null for update", [party.id]))[0];
      if (!round) throw new HttpError(409, "conflict");
      if (round.started_at !== null) throw new HttpError(409, "mission_started");
      await tx.query("insert into mission_players (round_id, user_id, joined_at) values ($1, $2, $3) on conflict do nothing", [round.id, user.id, now]);
      return { id: round.id, fresh: made.length > 0 };
    });
    await tell(party.id);
    if (opened.fresh) await notifyMissionsOpen(ctx, party, user.id).catch(() => undefined);
    return reply.status(201).send({ id: opened.id });
  });

  app.post<{ Params: { id: string } }>("/v1/missions/:id", async (request) => {
    const user = requireUser(request);
    const input = actionSchema.parse(request.body);
    const found = (await ctx.db.query<{ party_id: string }>("select party_id from mission_rounds where id = $1", [request.params.id]))[0];
    if (!found) throw new HttpError(404, "not_found");
    const party = await loadPartyForMember(ctx, found.party_id, user.id);
    const now = ctx.now();
    let claimed: string | null = null;
    const state = await ctx.db.transaction(async (tx) => {
      const locked = await lockRound(tx, request.params.id);
      if (!locked) throw new HttpError(404, "not_found");
      const { round, players } = await settle(tx, locked, now);
      // Leaving a round that has just ended is done already; anything else came too late.
      if (round.ended_at !== null) {
        if (input.action === "leave") return { round, players };
        throw new HttpError(409, "mission_over");
      }
      const mine = players.find((p) => p.userId === user.id && p.outAt === null);
      const started = round.started_at !== null;
      const put = async (next: MissionPlayer[]) => {
        await save(tx, round.id, players, next);
        return settle(tx, round, now);
      };
      const change = (patch: Partial<MissionPlayer>) => put(players.map((p) => (p === mine ? { ...p, ...patch } : p)));

      if (input.action === "join") {
        if (started) throw new HttpError(409, "mission_started");
        if ((await gone(tx, party.id, [user.id])).length) throw new HttpError(403, "not_going");
        if (!mine && players.length >= MISSION_MAX_PLAYERS) throw new HttpError(409, "full");
        await tx.query("insert into mission_players (round_id, user_id, joined_at) values ($1, $2, $3) on conflict do nothing", [round.id, user.id, now]);
        return settle(tx, round, now);
      }
      if (input.action === "stop") {
        // Whoever opened it can end it for everyone; so can whoever planned the party.
        if (round.created_by !== user.id && party.created_by !== user.id) throw new HttpError(403, "forbidden");
        if (!started) {
          await tx.query("delete from mission_rounds where id = $1", [round.id]);
          return { round: { ...round, ended_at: now }, players: [] };
        }
        const winner = mostHits(players);
        await tx.query("update mission_rounds set ended_at = $2, winner_id = $3 where id = $1", [round.id, now, winner]);
        return { round: { ...round, ended_at: now, winner_id: winner }, players };
      }
      if (!mine) throw new HttpError(403, "not_playing");
      if (input.action === "leave") {
        if (started) return put(takeOut(players, user.id, now, null));
        await tx.query("delete from mission_players where round_id = $1 and user_id = $2", [round.id, user.id]);
        return settle(tx, round, now);
      }
      if (input.action === "start") {
        if (started) return { round, players };
        if (players.length < MISSION_MIN_PLAYERS) throw new HttpError(409, "too_few");
        await save(tx, round.id, [], dealMissions(players.map((p) => p.userId), rng));
        await tx.query("update mission_rounds set started_at = $2 where id = $1", [round.id, now]);
        return { round: { ...round, started_at: now }, players: await playersOf(tx, round.id) };
      }
      if (!started) throw new HttpError(409, "mission_not_started");
      if (input.action === "claim") {
        if (mine.claimAt === null) claimed = mine.targetId;
        return change({ claimAt: mine.claimAt ?? now });
      }
      if (input.action === "unclaim") return change({ claimAt: null });
      if (input.action === "swap") {
        if (mine.swapped) throw new HttpError(409, "already_swapped");
        return change({ mission: otherMission(players, mine.mission, rng), swapped: true, claimAt: null });
      }
      // The answer is the target's alone: nobody can score by themselves.
      const hunter = players.find((p) => p.outAt === null && p.targetId === user.id && p.claimAt !== null);
      if (!hunter) throw new HttpError(409, "no_claim");
      if (input.caught) return put(takeOut(players, user.id, now, hunter.userId));
      return put(players.map((p) => (p === hunter ? { ...p, claimAt: null } : p)));
    });
    await tell(party.id);
    if (claimed) await notifyMissionClaim(ctx, party, user.id, claimed).catch(() => undefined);
    return { round: state.players.length ? await viewFor(ctx, state.round, state.players, user.id) : null };
  });
}
