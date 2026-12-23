import { estimateBac, POISONING_CARD_THRESHOLD, type BodyProfile, type DrinkIntake, type FoodLevel } from "@crew/bac";
import type { Context } from "./context";
import type { Db } from "./db";
import { notifyDanger, notifyQuiet, notifyUnwell } from "./notifications/producers";
import { closeEnded, lastLocalHour } from "./partyLife";
import { crewTimeZone } from "./territory";
import { DEFAULT_DAY_BOUNDARY_HOUR } from "./time";

// The server keeps an eye on the night: who went quiet (N-29), whose estimate went past 2.0 g/L
// (O-88), who should hear first that someone is unwell (N-36). Alerts travel as live-socket hints;
// every phone then reads the party through the normal endpoints, so access rules stay in one place.

const HOUR_MS = 3_600_000;
/** Drinks this long before a party starts still count in its live BACs. */
export const PRE_PARTY_MS = 12 * HOUR_MS;
/** N-29: default for a new party, in minutes. */
export const QUIET_AFTER_DEFAULT_MIN = 45;
/** N-29: at the same bar as somebody awake, a silence is a phone in a pocket for this many times longer. */
const COMPANY_FACTOR = 2;
/** N-29: the others hear about the same person this many times a night, no more. */
const QUIET_ALERTS_PER_NIGHT = 2;
/** N-29: on a trip, silence means something in the evening only; asleep or on the beach, nobody taps. */
const TRIP_WATCH_FROM_HOUR = 21;
const TRIP_WATCH_MS = 9 * HOUR_MS;
/** O-88: told again only after the estimate came back this far under the threshold. */
const DANGER_RESET_BELOW = POISONING_CARD_THRESHOLD - 0.2;
/** N-36: this many of the nearest members hear first when positions are shared. */
export const UNWELL_NEAREST = 3;
/** N-36: then everyone else, if it still lasts. */
export const UNWELL_WIDEN_MS = 3 * 60_000;

export interface SealedDrink {
  volumeMl: number;
  abv: number;
  withFood: boolean;
  food?: FoodLevel;
  name?: string | null;
}

export function intakeOf(ctx: Context, row: { id: string; sealed: string; consumed_at: number }): DrinkIntake {
  const body = ctx.sealer.open<SealedDrink>(row.sealed);
  return { id: row.id, volumeMl: body.volumeMl, abv: body.abv, consumedAt: row.consumed_at, withFood: body.withFood, ...(body.food ? { food: body.food } : {}) };
}

async function goingIds(db: Db, partyId: string): Promise<string[]> {
  return (await db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [partyId])).map((m) => m.user_id);
}

/** One member's estimate at `at`, from their own drinks; null without a body profile. */
export async function memberBac(ctx: Context, userId: string, partyStartsAt: number, at: number): Promise<number | null> {
  const profile = (await ctx.db.query<{ sealed: string }>("select sealed from body_profiles where user_id = $1", [userId]))[0];
  if (!profile) return null;
  const rows = await ctx.db.query<{ id: string; sealed: string; consumed_at: number }>(
    "select id, sealed, consumed_at from drinks where user_id = $1 and deleted_at is null and consumed_at between $2 and $3",
    [userId, partyStartsAt - PRE_PARTY_MS, at],
  );
  return estimateBac(rows.map((r) => intakeOf(ctx, r)), ctx.sealer.open<BodyProfile>(profile.sealed), at).bac;
}

interface LivePartyRow {
  id: string;
  crew_id: string;
  kind: "party" | "trip";
  starts_at: number;
  ends_at: number;
  closed_at: number | null;
  quiet_after_minutes: number;
}

/** The stretch of a party the watch looks at: all of it, or the current evening of a trip. */
export interface Watch {
  on: boolean;
  /** Signs of life from here on; before it, silence says nothing. */
  from: number;
  /** Counters and "home" start again here. */
  dayFrom: number;
}

export async function watchOf(ctx: Context, party: Pick<LivePartyRow, "crew_id" | "kind" | "starts_at">, now: number): Promise<Watch> {
  if (party.kind === "party") return { on: true, from: party.starts_at, dayFrom: 0 };
  const timeZone = await crewTimeZone(ctx.db, party.crew_id);
  const from = lastLocalHour(now, timeZone, TRIP_WATCH_FROM_HOUR);
  return { on: now - from < TRIP_WATCH_MS, from, dayFrom: lastLocalHour(now, timeZone, DEFAULT_DAY_BOUNDARY_HOUR) };
}

interface Watched {
  home_safe_at: number | null;
  last_seen_at: number | null;
  arrived_at: number | null;
  last_activity_at: number | null;
}

/** O-37: seen at this party at least once. */
const wasThere = (m: Pick<Watched, "arrived_at" | "last_activity_at">) => m.arrived_at !== null || m.last_activity_at !== null;

/** N-29: at the party, not home, and nothing from them for longer than the party allows. */
export function isQuiet(party: Pick<LivePartyRow, "quiet_after_minutes">, watch: Watch, m: Watched, now: number, inCompany = false): boolean {
  const allowed = party.quiet_after_minutes * 60_000 * (inCompany ? COMPANY_FACTOR : 1);
  return watch.on && m.home_safe_at === null && wasThere(m) && m.last_seen_at !== null && m.last_seen_at >= watch.from && now - m.last_seen_at > allowed;
}

/** N-29: who is checked in at the same bar as someone of the party who did give a sign lately. */
export async function inCompany(ctx: Context, party: Pick<LivePartyRow, "id" | "starts_at" | "quiet_after_minutes">, now: number): Promise<Set<string>> {
  const rows = await ctx.db.query<{ user_id: string }>(
    `with here as (
       select distinct on (c.user_id) c.user_id, c.venue_id, m.last_seen_at
       from check_ins c join party_members m on m.user_id = c.user_id and m.party_id = $1 and m.response = 'going' and m.home_safe_at is null
       where c.ended_at is null and c.verdict in ('accepted', 'unverified') and c.at >= $2 order by c.user_id, c.at desc
     )
     select a.user_id from here a where exists (select 1 from here b where b.venue_id = a.venue_id and b.user_id <> a.user_id and b.last_seen_at >= $3)`,
    [party.id, party.starts_at - PRE_PARTY_MS, now - party.quiet_after_minutes * 60_000],
  );
  return new Set(rows.map((r) => r.user_id));
}

/**
 * The minute sweep, every open live view and a new drink all run these checks, often at once. Whoever
 * marks the row first sends the alert, so nobody hears it twice.
 */
async function claimAlert(db: Db, mark: string, unclaimed: string, partyId: string, userId: string, now: number, more: unknown[] = []): Promise<boolean> {
  const rows = await db.query(`update party_members set ${mark} where party_id = $1 and user_id = $2 and ${unclaimed} returning user_id`, [partyId, userId, now, ...more]);
  return rows.length > 0;
}

/** O-88: past 2.0 g/L the rest of the party is told once, with the way to the SOS on their card. */
export async function checkDanger(ctx: Context, party: Pick<LivePartyRow, "id" | "starts_at">, userId: string): Promise<boolean> {
  const now = ctx.now();
  const bac = await memberBac(ctx, userId, party.starts_at, now);
  if (bac === null) return false;
  const row = (
    await ctx.db.query<{ danger_alerted_at: number | null; closed_at: number | null }>(
      "select m.danger_alerted_at, p.closed_at from party_members m join parties p on p.id = m.party_id where m.party_id = $1 and m.user_id = $2",
      [party.id, userId],
    )
  )[0];
  // A drink that syncs once the night is over is history: nobody is there to go and look.
  if (!row || row.closed_at !== null) return false;
  if (bac < DANGER_RESET_BELOW && row.danger_alerted_at !== null) {
    await ctx.db.query("update party_members set danger_alerted_at = null where party_id = $1 and user_id = $2", [party.id, userId]);
    return false;
  }
  if (bac < POISONING_CARD_THRESHOLD || row.danger_alerted_at !== null) return false;
  if (!(await claimAlert(ctx.db, "danger_alerted_at = $3", "danger_alerted_at is null", party.id, userId, now))) return false;
  const others = (await goingIds(ctx.db, party.id)).filter((id) => id !== userId);
  ctx.live.notify(others, { type: "party.danger", partyId: party.id, userId });
  await notifyDanger(ctx, party.id, userId, others);
  return true;
}

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * N-36: when the unwell member and others share their position, the nearest hear at once and the
 * rest a few minutes later if it still lasts (see sweepParty). Without positions, everyone at once.
 */
export async function tellUnwell(ctx: Context, partyId: string, userId: string): Promise<string[]> {
  const others = (await goingIds(ctx.db, partyId)).filter((id) => id !== userId);
  const positions = await ctx.db.query<{ user_id: string; sealed: string }>("select user_id, sealed from party_locations where party_id = $1", [partyId]);
  const at = new Map(positions.map((p) => [p.user_id, ctx.sealer.open<{ lat: number; lng: number }>(p.sealed)]));
  const mine = at.get(userId);
  const located = mine ? others.filter((id) => at.has(id)) : [];
  let first = others;
  if (mine && located.length > 0) {
    first = located.sort((a, b) => distanceM(mine, at.get(a)!) - distanceM(mine, at.get(b)!)).slice(0, UNWELL_NEAREST);
  }
  const everyone = first.length === others.length;
  await ctx.db.query("update party_members set unwell_widened_at = $3 where party_id = $1 and user_id = $2", [partyId, userId, everyone ? ctx.now() : null]);
  ctx.live.notify(first, { type: "party.unwell", partyId, userId, near: !everyone });
  await notifyUnwell(ctx, partyId, userId, first);
  return first;
}

/**
 * One pass over a live party: members gone quiet longer than the party's threshold (N-29), unwell
 * alerts to widen (N-36), estimates past 2.0 g/L (O-88). Run by the server every minute and when
 * someone opens the live view, so it works with or without a timer.
 */
export async function sweepParty(ctx: Context, party: LivePartyRow): Promise<void> {
  const now = ctx.now();
  if (party.closed_at !== null || party.starts_at > now || party.ends_at < now) return;
  const watch = await watchOf(ctx, party, now);
  // On a trip, "home" was last night's: a new day starts out again.
  if (watch.dayFrom) await ctx.db.query("update party_members set home_safe_at = null where party_id = $1 and home_safe_at < $2", [party.id, watch.dayFrom]);
  const members = await ctx.db.query<
    Watched & {
      user_id: string;
      quiet_alerted_at: number | null;
      battery_low: boolean;
      unwell_at: number | null;
      unwell_widened_at: number | null;
    }
  >(
    `select user_id, home_safe_at, last_seen_at, arrived_at, last_activity_at, quiet_alerted_at, battery_low, unwell_at, unwell_widened_at
     from party_members where party_id = $1 and response = 'going'`,
    [party.id],
  );
  const ids = members.map((m) => m.user_id);
  const together = await inCompany(ctx, party, now);
  for (const m of members) {
    const others = ids.filter((id) => id !== m.user_id);
    if (isQuiet(party, watch, m, now, together.has(m.user_id)) && (m.quiet_alerted_at === null || m.quiet_alerted_at < m.last_seen_at!)) {
      // Someone home and asleep cannot go and look. When nobody else gave a sign of being there, whoever said yes hears it.
      const out = members.filter((o) => o.user_id !== m.user_id && o.home_safe_at === null);
      const there = out.filter(wasThere);
      const told = (there.length ? there : out).map((o) => o.user_id);
      if (
        told.length &&
        (await claimAlert(
          ctx.db,
          "quiet_alerted_at = $3, quiet_alerts = case when quiet_night = $4 then quiet_alerts + 1 else 1 end, quiet_night = $4",
          "(quiet_alerted_at is null or quiet_alerted_at < last_seen_at) and (quiet_night is distinct from $4 or quiet_alerts < $5)",
          party.id,
          m.user_id,
          now,
          [watch.from, QUIET_ALERTS_PER_NIGHT],
        ))
      ) {
        // QOL-10: a dead phone is not a missing person; the hint says the battery was low.
        ctx.live.notify(told, { type: "party.quiet", partyId: party.id, userId: m.user_id, batteryLow: m.battery_low });
        await notifyQuiet(ctx, party.id, m.user_id, told);
      }
    }
    if (
      m.unwell_at !== null &&
      m.home_safe_at === null &&
      m.unwell_widened_at === null &&
      now - m.unwell_at >= UNWELL_WIDEN_MS &&
      (await claimAlert(ctx.db, "unwell_widened_at = $3", "unwell_at is not null and unwell_widened_at is null", party.id, m.user_id, now))
    ) {
      ctx.live.notify(others, { type: "party.unwell", partyId: party.id, userId: m.user_id, near: false });
      // Those told first keep one inbox line: the notification collapses on the same person.
      await notifyUnwell(ctx, party.id, m.user_id, others);
    }
    await checkDanger(ctx, party, m.user_id);
  }
}

/** Every party live right now. */
export async function sweepLiveParties(ctx: Context): Promise<void> {
  await closeEnded(ctx);
  const now = ctx.now();
  const parties = await ctx.db.query<LivePartyRow>(
    "select id, crew_id, kind, starts_at, ends_at, closed_at, quiet_after_minutes from parties where closed_at is null and starts_at <= $1 and ends_at >= $1",
    [now],
  );
  for (const party of parties) await sweepParty(ctx, party);
}
