import type { Context } from "./context";
import type { Db } from "./db";
import { offsetMinutes } from "./time";

// O-40, N-29: when a party ends, and what counts as a sign that someone is fine.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A party never stays open for days (O-40). */
export const MAX_PARTY_MS = 18 * HOUR_MS;
export const MAX_TRIP_MS = 10 * DAY_MS;
/** O-40: past the planned end, a sign of life this recent keeps the party going. */
const STILL_GOING_MS = 45 * MINUTE_MS;
const EXTENSION_MS = 30 * MINUTE_MS;
/** O-40: "still out" keeps the party going at least this long. */
const STILL_OUT_MS = HOUR_MS;
/** Nights older than this get no home check: the sweeper never wakes up old parties (N-25). */
export const HOME_WINDOW_MS = 6 * HOUR_MS;
/** N-25: marks when someone was last asked whether they are home, whatever the party. */
export const HOME_ASKED = "homecheck";
/** A shared position older than this is dropped (N-07 auto-expiry). */
const LOCATION_TTL_MS = 15 * MINUTE_MS;

/** How long a check-in, or the last "still here", says where someone is. */
export const OPEN_CHECK_IN_MS = 6 * 3_600_000;

/** Someone who said yes and gave no sign of being there was not there (O-37). `m` is party_members. */
export const WAS_THERE = "(m.arrived_at is not null or m.last_activity_at is not null)";

/** Where the end moves to, given the last sign of life of the people not home yet. */
export function goesOnUntil(party: { starts_at: number; ends_at: number }, lastSeenAt: number | null): number {
  const latest = party.starts_at + MAX_PARTY_MS;
  let end = party.ends_at;
  while (lastSeenAt !== null && end - lastSeenAt <= STILL_GOING_MS && end < latest) end = Math.min(end + EXTENSION_MS, latest);
  return end;
}

/**
 * Settles every party past its end, or only one person's: it goes on while someone not home gives
 * signs of life, otherwise it closes. The answer is the same however late it is asked. A trip ends
 * as planned. Returns the parties whose end moved.
 */
export async function settleEnds(db: Db, now: number, userId: string | null = null): Promise<string[]> {
  const ended = await db.query<{ id: string; kind: string; starts_at: number; ends_at: number; last_seen_at: number | null }>(
    `select p.id, p.kind, p.starts_at, p.ends_at, max(m.last_seen_at) as last_seen_at
     from parties p left join party_members m on m.party_id = p.id and m.response = 'going' and m.home_safe_at is null
     where p.closed_at is null and p.ends_at < $1 and ($2::uuid is null or p.id in (select party_id from party_members where user_id = $2))
     group by p.id order by p.id`,
    [now, userId],
  );
  const moved: string[] = [];
  for (const party of ended) {
    const end = party.kind === "party" ? goesOnUntil(party, party.last_seen_at) : party.ends_at;
    // Another request may have settled it meanwhile: the first one wins.
    const settled = await db.query("update parties set ends_at = $2, closed_at = $3 where id = $1 and closed_at is null and ends_at = $4 returning id", [party.id, end, end < now ? end : null, party.ends_at]);
    if (settled.length && end > party.ends_at) moved.push(party.id);
  }
  return moved;
}

/** Closes every party past its end, so nothing stays open for days. Positions go with it (SEC-06). */
export async function closeEnded(ctx: Context): Promise<void> {
  const moved = await settleEnds(ctx.db, ctx.now());
  await ctx.db.query("delete from party_locations where at < $1 or party_id in (select id from parties where closed_at is not null)", [ctx.now() - LOCATION_TTL_MS]);
  await ctx.db.query(
    "update party_members set last_known_sealed = null, last_known_at = null where last_known_sealed is not null and party_id in (select id from parties where closed_at is not null)",
  );
  await tellNewEnds(ctx, moved);
}

/** Every phone hears that the end moved: it plans its own reminders on it. */
export async function tellNewEnds(ctx: Context, partyIds: readonly string[]): Promise<void> {
  for (const partyId of partyIds) {
    const members = await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response <> 'declined'", [partyId]);
    ctx.live.notify(members.map((m) => m.user_id), { type: "party.changed", partyId });
  }
}

/**
 * N-29: this person did something with the app at `at`. It holds in every party of theirs that is on.
 * Only for what they do themselves: never a round someone else logs, a battery level or a position.
 * Parties past their end are settled first; returns those that go on.
 */
export async function signOfLife(db: Db, userId: string, now: number, at = now): Promise<string[]> {
  const moved = await settleEnds(db, now, userId);
  await db.query(
    `update party_members m set last_seen_at = greatest(coalesce(m.last_seen_at, 0), $3) from parties p
     where p.id = m.party_id and m.user_id = $1 and m.response = 'going' and p.closed_at is null and p.starts_at <= $2 and p.starts_at <= $3`,
    [userId, now, Math.min(at, now)],
  );
  return moved;
}

/** The same for a route that has nothing else to say about the party. */
export async function seenAlive(ctx: Context, userId: string, at = ctx.now()): Promise<void> {
  await tellNewEnds(ctx, await signOfLife(ctx.db, userId, ctx.now(), at));
}

/** O-37: this person is at this party, seen for the first time. */
export async function markArrived(db: Db, partyId: string, userId: string, at: number): Promise<void> {
  await db.query("update party_members set arrived_at = coalesce(arrived_at, $3) where party_id = $1 and user_id = $2", [partyId, userId, at]);
}

/**
 * The end was wrong: the party is on again until `endsAt`, and what its end set off is taken back.
 * With `answeredBy`, only that person is asked again whether they are home at the next end: the
 * question the others got still stands.
 */
export async function reopenParty(db: Db, partyId: string, endsAt: number, answeredBy: string | null = null): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("update parties set closed_at = null, ends_at = $2 where id = $1", [partyId, endsAt]);
    await tx.query("delete from notification_marks where key in ($1, $2)", [`recap:${partyId}`, `nothome:${partyId}`]);
    await tx.query("delete from notification_marks where key in ($1, $2) and ($3::uuid is null or user_id = $3) and user_id in (select user_id from party_members where party_id = $4)", [
      `homecheck:${partyId}`,
      HOME_ASKED,
      answeredBy,
      partyId,
    ]);
    await tx.query("delete from notifications where party_id = $1 and (kind in ('recapReady', 'notHome') or (kind = 'homeCheck' and ($2::uuid is null or user_id = $2)))", [partyId, answeredBy]);
  });
}

/** O-40: someone is still out, so the party goes on at least an hour, reopened if it was over. False when it already lasted as long as a party may. */
export async function keepGoing(db: Db, party: { id: string; kind: string; starts_at: number; ends_at: number; closed_at: number | null }, userId: string, now: number): Promise<boolean> {
  const end = Math.min(Math.max(party.ends_at, now + STILL_OUT_MS), party.starts_at + MAX_PARTY_MS);
  if (party.kind !== "party" || party.starts_at > now || end <= now) return false;
  if (party.closed_at === null) await db.query("update parties set ends_at = $2 where id = $1", [party.id, end]);
  else await reopenParty(db, party.id, end, userId);
  return true;
}

/** The last moment at or before `now` when the clocks of `timeZone` showed `hour`:00. */
export function lastLocalHour(now: number, timeZone: string, hour: number): number {
  const shift = hour * HOUR_MS - offsetMinutes(now, timeZone) * MINUTE_MS;
  return Math.floor((now - shift) / DAY_MS) * DAY_MS + shift;
}
