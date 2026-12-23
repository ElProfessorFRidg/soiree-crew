import { RULES_V1, seasonBounds } from "@crew/territory";
import type { Context } from "./context";
import { notifyTakeover } from "./notifications/producers";
import { crewStandings, currentSeason, settleBoss } from "./territory";
import { offsetMinutes } from "./time";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const VESTING_MS = RULES_V1.vestingMinutes * MINUTE_MS;
const GRACE_MS = RULES_V1.proofGraceMinutes * MINUTE_MS;
/** The first pass after a start goes over this season and the one before, for what no pass saw. */
const CATCH_UP_MS = 62 * DAY_MS;
/** After a start, a crown won longer ago than this is recorded without a notification. */
const NEWS_MS = 30 * MINUTE_MS;

const lastPass = new WeakMap<Context, number>();

interface Row {
  crew_id: string;
  venue_id: string;
  time_zone: string;
  at: number;
}

/**
 * TER-04: a check-in is worth nothing until it vests, 15 minutes in, so the crown moves when no
 * request comes in. Run every minute: the venues where a check-in started or stopped earning since
 * the last pass get their boss again, in the season of that check-in. A second run changes nothing.
 */
export async function sweepBosses(ctx: Context): Promise<void> {
  const now = ctx.now();
  const known = lastPass.get(ctx);
  const since = known ?? now - CATCH_UP_MS;
  const rows = await ctx.db.query<Row>(
    `select distinct v.crew_id, c.venue_id, cr.time_zone, c.at from check_ins c
     join venues v on v.id = c.venue_id and v.kind <> 'home' join crews cr on cr.id = v.crew_id
     where c.verdict = 'accepted' and c.private = false and c.at > $1 and c.at <= $2
       and (c.at + $3 > $4 or c.last_proof_at + $5 between $4 and $6)`,
    [since - DAY_MS, now - VESTING_MS, VESTING_MS, since, GRACE_MS, now],
  );
  const groups = new Map<string, { crewId: string; season: string; timeZone: string; venues: Map<string, number> }>();
  for (const r of rows) {
    const season = currentSeason(r.at, r.time_zone);
    const key = `${r.crew_id}|${season}`;
    const group = groups.get(key) ?? { crewId: r.crew_id, season, timeZone: r.time_zone, venues: new Map<string, number>() };
    group.venues.set(r.venue_id, Math.max(group.venues.get(r.venue_id) ?? 0, r.at));
    groups.set(key, group);
  }
  for (const { crewId, season, timeZone, venues } of groups.values()) {
    const over = season !== currentSeason(now, timeZone);
    // A finished season keeps the mayors it has: people left since, and their runner-up did not win.
    const settled = over && known === undefined ? await mayorsOf(ctx, [...venues.keys()], season) : new Set<string>();
    const open = [...venues].filter(([venueId]) => !settled.has(venueId));
    if (!open.length) continue;
    const standings = await crewStandings(ctx, crewId, season);
    const { end } = seasonBounds(season, offsetMinutes(Date.parse(`${season}-15T12:00:00Z`), timeZone));
    let moved = false;
    for (const [venueId, at] of open) {
      const takeover = await settleBoss(ctx, venueId, season, standings, Math.min(now, end - 1));
      if (!takeover) continue;
      moved = true;
      if (!over && (known !== undefined || now - (at + VESTING_MS) < NEWS_MS)) await notifyTakeover(ctx, crewId, takeover);
    }
    if (moved) {
      const members = await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [crewId]);
      ctx.live.notify(members.map((m) => m.user_id), { type: "crew.changed", crewId });
    }
  }
  lastPass.set(ctx, now);
}

async function mayorsOf(ctx: Context, venueIds: string[], season: string): Promise<Set<string>> {
  const rows = await ctx.db.query<{ venue_id: string }>("select distinct venue_id from reigns where season = $1 and venue_id = any($2::uuid[])", [season, venueIds]);
  return new Set(rows.map((r) => r.venue_id));
}
