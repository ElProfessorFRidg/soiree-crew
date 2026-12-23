import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { holdsAlcohol } from "../alcohol";
import { assertCrewMember, HttpError, requireUser, type Context } from "../context";
import { priceChange, spendPerVisit } from "../hours";
import { nightsPerPerson, nightsTogether, partiesTogether, type NightTogether } from "../nights";
import { anniversary, byMonth, byWeekday, calendarNights, crewStreak, milestoneMoments, milestones, MIN_FAVOURITE_NIGHTS, MIN_HABIT_NIGHTS, MIN_WEEKDAY_NIGHTS, nightsBetween, outings, usualTime, type Moment } from "../stats";
import { LATE_HOME_MS, ownNights, personalClock, personalHabits, sharingPeople } from "../habits";
import { crewTimeZone, currentSeason } from "../territory";
import { GAME_WINNER_BADGE, gameWins } from "./games";
import { lastChampions, nightsEach } from "./leaderboards";
import { dayBoundaryOf, nightOf, offsetMinutes } from "../time";
import { seasonBounds } from "@crew/territory";

/** RANK-09: drinking-based boards follow the same flag as the main leaderboard. */
const drinkingBoards = () => (process.env.DRINKING_LEADERBOARD ?? "on") !== "off";

/** The evenings a place was visited, busiest first. A check-in counts people, not evenings. */
function eveningsByVenue(visits: readonly { venue_id: string; name: string; at: number }[], keyOf: (at: number) => string): { venueId: string; name: string; evenings: number }[] {
  const venues = new Map<string, { name: string; keys: Set<string> }>();
  for (const v of visits) {
    const entry = venues.get(v.venue_id) ?? { name: v.name, keys: new Set<string>() };
    entry.keys.add(keyOf(Number(v.at)));
    venues.set(v.venue_id, entry);
  }
  return [...venues].map(([venueId, v]) => ({ venueId, name: v.name, evenings: v.keys.size })).sort((a, b) => b.evenings - a.evenings || a.name.localeCompare(b.name));
}

/** The one entry ahead of all the others, or nothing: a tie has no favourite. */
function ahead<T>(sorted: readonly T[], value: (item: T) => number): T | null {
  const [first, second] = sorted;
  return first !== undefined && (second === undefined || value(first) > value(second)) ? first : null;
}

/**
 * JOY-08: milestones (nights together, anniversaries) and the crew's first venue conquered:
 * the earliest reign at one of its bars. Moments count nights and moments, never drinks.
 */
async function crewMoments(ctx: Context, crewId: string, nights: string[], createdNight: string, tonight: string, timeZone: string): Promise<Moment[]> {
  const moments = milestoneMoments(nights, createdNight, tonight);
  const first = await ctx.db.query<{ started_at: number; user_id: string; display_name: string; name: string }>(
    `select r.started_at, r.user_id, u.display_name, v.name from reigns r join venues v on v.id = r.venue_id and v.crew_id = $1
     join users u on u.id = r.user_id order by r.started_at limit 1`,
    [crewId],
  );
  if (first[0]) {
    moments.push({
      id: "first-conquest",
      kind: "firstConquest",
      value: null,
      night: nightOf(first[0].started_at, timeZone),
      venueName: first[0].name,
      userId: first[0].user_id,
      name: first[0].display_name,
    });
  }
  // push: crew.milestone (once, on the night a moment is reached)
  return moments.sort((a, b) => a.night.localeCompare(b.night));
}

/** N-14: the crew calendar covers 26 weeks, which still fits a phone's width at a readable size. */
const CALENDAR_WEEKS = 26;
const HOUR_MS = 3_600_000;

/**
 * N-16: narrows a crew's nights together to one venue (a member checked in there, publicly) and/or
 * one person (they were there). The person must be me or someone whose nights I may see (PROF-01).
 */
async function filterCrewNights(
  ctx: Context,
  q: { crewId: string; viewerId: string; keyOf: (at: number) => string; venueId: string | undefined; userId: string | undefined },
  nights: NightTogether[],
): Promise<{ together: NightTogether[]; options: { venues: { id: string; name: string }[]; people: { userId: string; name: string }[] } }> {
  const venues = await ctx.db.query<{ id: string; name: string }>(
    `select distinct v.id, v.name from venues v join check_ins c on c.venue_id = v.id and c.verdict = 'accepted' and c.private = false
     join crew_members m on m.crew_id = $1 and m.user_id = c.user_id
     where v.crew_id = $1 and v.kind <> 'home' order by v.name`,
    [q.crewId],
  );
  const people = await sharingPeople(ctx, q.viewerId, q.crewId);
  let together = nights;
  if (q.venueId) {
    if (!venues.some((v) => v.id === q.venueId)) throw new HttpError(404, "not_found");
    const visits = await ctx.db.query<{ at: number; party_id: string | null }>(
      `select c.at, c.party_id from check_ins c join crew_members m on m.crew_id = $1 and m.user_id = c.user_id
       where c.venue_id = $2 and c.verdict = 'accepted' and c.private = false`,
      [q.crewId, q.venueId],
    );
    const visited = new Set(visits.map((v) => q.keyOf(v.at)));
    const linked = new Set(visits.map((v) => v.party_id));
    // One evening of a trip at this bar says nothing about its other evenings.
    together = together.filter((n) => visited.has(n.key) || (!n.trip && linked.has(n.partyId)));
  }
  if (q.userId) {
    if (q.userId !== q.viewerId && !people.some((p) => p.userId === q.userId)) throw new HttpError(403, "not_visible");
    together = together.filter((n) => n.people.has(q.userId!));
  }
  return { together, options: { venues, people } };
}

/**
 * N-14: hours out, from what was logged: each night of a party runs from its first sign of life
 * (a drink, a check-in) to its last (a drink, leaving a venue, getting home). Nights with nothing
 * logged are left out rather than guessed.
 */
async function crewHoursOut(ctx: Context, nights: readonly NightTogether[], keyOf: (at: number) => string): Promise<{ total: number; perNight: number | null; nights: number }> {
  const ids = [...new Set(nights.map((n) => n.partyId))];
  // On a trip, only the evenings asked for.
  const evenings = new Set(nights.filter((n) => n.trip).map((n) => `${n.partyId}|${n.key}`));
  const trips = new Set(nights.filter((n) => n.trip).map((n) => n.partyId));
  if (!ids.length) return { total: 0, perNight: null, nights: 0 };
  const rows = await ctx.db.query<{ party_id: string; at: number; until: number }>(
    `select d.party_id, d.consumed_at as at, d.consumed_at as until from drinks d
       join party_members m on m.party_id = d.party_id and m.user_id = d.user_id and m.response = 'going'
       where d.party_id = any($1::uuid[]) and d.deleted_at is null and d.consumed_at > 0
     union all
     select c.party_id, c.at, least(coalesce(c.ended_at, c.last_proof_at), c.at + 43200000) as until from check_ins c
       where c.party_id = any($1::uuid[]) and c.verdict = 'accepted'
     union all
     select m.party_id, m.home_safe_at as at, m.home_safe_at as until from party_members m
       where m.party_id = any($1::uuid[]) and m.response = 'going' and m.home_safe_at is not null`,
    [ids],
  );
  const spans = outings(rows.map((r) => ({ key: r.party_id, from: Number(r.at), to: Number(r.until) })))
    .filter((s) => !trips.has(s.key) || evenings.has(`${s.key}|${keyOf(s.first)}`))
    .map((s) => (s.last - s.first) / HOUR_MS)
    .filter((h) => h > 0);
  const total = spans.reduce((s, h) => s + h, 0);
  return { total: Math.round(total * 10) / 10, perNight: spans.length ? Math.round((total / spans.length) * 10) / 10 : null, nights: spans.length };
}

export function statsRoutes(app: FastifyInstance, ctx: Context): void {
  /** N-14 habits, JOY-06 streak, JOY-08 milestones and RANK-05 secondary boards for one crew. */
  app.get<{ Params: { id: string }; Querystring: { venueId?: string; userId?: string } }>("/v1/crews/:id/stats", async (request) => {
    const user = requireUser(request);
    await assertCrewMember(ctx, request.params.id, user.id);
    const crewId = request.params.id;
    const filter = z.object({ venueId: z.string().uuid().optional(), userId: z.string().uuid().optional() }).parse(request.query);
    const timeZone = await crewTimeZone(ctx.db, crewId);
    // QOL-02: nights as the person asking counts them.
    const boundary = await dayBoundaryOf(ctx.db, user.id);
    const now = ctx.now();
    const tonight = nightOf(now, timeZone, boundary);

    const keyOf = (at: number) => nightOf(at, timeZone, boundary);
    const allTogether = nightsTogether(await partiesTogether(ctx.db, crewId, now), keyOf);
    // JOY-06, JOY-08: the streak and milestones belong to the whole crew, whatever the filter.
    const allNights = [...new Set(allTogether.map((n) => n.key))];
    const filtered = await filterCrewNights(ctx, { crewId, viewerId: user.id, keyOf, venueId: filter.venueId, userId: filter.userId }, allTogether);
    const nights = [...new Set(filtered.together.map((n) => n.key))];
    const hoursOut = await crewHoursOut(ctx, filtered.together, keyOf);
    const crew = (await ctx.db.query<{ created_at: number; leaderboard_enabled: boolean }>("select created_at, leaderboard_enabled from crews where id = $1", [crewId]))[0]!;

    const visits = await ctx.db.query<{ venue_id: string; name: string; at: number }>(
      `select c.venue_id, v.name, c.at from check_ins c join venues v on v.id = c.venue_id and v.crew_id = $1 and v.kind <> 'home'
       join crew_members m on m.crew_id = $1 and m.user_id = c.user_id
       where c.verdict = 'accepted' and c.private = false and ($2::uuid is null or c.user_id = $2)`,
      [crewId, filter.userId ?? null],
    );
    const topVenues = eveningsByVenue(visits, keyOf).slice(0, 5);

    // RANK-05: members who stay on the board; each metric counts only what was earned in this crew.
    const members = await ctx.db.query<{ user_id: string; display_name: string }>(
      "select m.user_id, u.display_name from crew_members m join users u on u.id = m.user_id where m.crew_id = $1 and m.leaderboard_opt_out = false",
      [crewId],
    );
    // N-34: seniority and badges for what keeps a crew going, never for drinking.
    const everyone = await ctx.db.query<{ user_id: string; display_name: string; joined_at: number; organised: number; home_safe: number }>(
      `select m.user_id, u.display_name, m.joined_at,
              (select count(*)::int from parties p where p.crew_id = $1 and p.created_by = m.user_id and p.starts_at <= $2) as organised,
              (select count(*)::int from party_members pm join parties p on p.id = pm.party_id
                 where p.crew_id = $1 and pm.user_id = m.user_id and pm.home_safe_at is not null) as home_safe
       from crew_members m join users u on u.id = m.user_id where m.crew_id = $1 order by m.joined_at`,
      [crewId, now],
    );
    const ids = members.map((m) => m.user_id);
    const going = ids.length
      ? await ctx.db.query<{ user_id: string; party_id: string; designated_driver: boolean; trip: boolean; home_at: number | null }>(
          `select m.user_id, m.party_id, m.designated_driver, p.kind = 'trip' as trip,
                  case when m.home_safe_at between p.starts_at and coalesce(p.closed_at, p.ends_at) + $4 then m.home_safe_at end as home_at from party_members m join parties p on p.id = m.party_id
           where p.crew_id = $1 and m.response = 'going' and m.user_id = any($2::uuid[]) and p.starts_at <= $3`,
          [crewId, ids, now, LATE_HOME_MS],
        )
      : [];
    const nightsOf = await nightsEach(ctx, crewId, ids, timeZone);
    const partyIds = [...new Set(going.map((g) => g.party_id))];
    const drinks = partyIds.length
      ? await ctx.db.query<{ user_id: string; party_id: string; consumed_at: number }>(
          `select user_id, party_id, consumed_at from drinks where party_id = any($1::uuid[]) and deleted_at is null and ${holdsAlcohol()}`,
          [partyIds],
        )
      : [];
    const water = partyIds.length
      ? await ctx.db.query<{ user_id: string; party_id: string }>("select user_id, party_id from water where party_id = any($1::uuid[]) and deleted_at is null", [partyIds])
      : [];
    const reigns = ids.length
      ? await ctx.db.query<{ user_id: string; n: number }>(
          `select r.user_id, count(*)::int as n from reigns r join venues v on v.id = r.venue_id and v.crew_id = $1
           where r.ended_at is null and r.season = $3 and r.user_id = any($2::uuid[]) group by r.user_id`,
          [crewId, ids, currentSeason(now, timeZone)],
        )
      : [];
    // RANK-05, N-34: games won in the crew; RANK-04: champions of last week and last month.
    const wins = await gameWins(ctx.db, crewId);
    const champions = crew.leaderboard_enabled
      ? { nights: await lastChampions(ctx, crewId, user.id, "nights"), games: await lastChampions(ctx, crewId, user.id, "games") }
      : null;

    // RANK-05: the median on the night's own clock, once three nights say something.
    const usual = (times: number[]) => (times.length >= MIN_HABIT_NIGHTS ? usualTime(times, (at) => offsetMinutes(at, timeZone), boundary) : null);
    const boards = members.map((m) => {
      const mine = going.filter((g) => g.user_id === m.user_id);
      // A trip has several evenings and one "home safe": it says nothing about a usual one.
      const single = mine.filter((g) => !g.trip);
      const firsts = single
        .map((g) => drinks.filter((d) => d.user_id === m.user_id && d.party_id === g.party_id).map((d) => d.consumed_at))
        .filter((list) => list.length)
        .map((list) => Math.min(...list.map(Number)));
      const homes = single.flatMap((g) => (g.home_at === null ? [] : [Number(g.home_at)]));
      const myDrinks = drinks.filter((d) => d.user_id === m.user_id).length;
      const myWater = water.filter((w) => w.user_id === m.user_id).length;
      const drove = mine.filter((g) => g.designated_driver && !drinks.some((d) => d.user_id === m.user_id && d.party_id === g.party_id)).length;
      return {
        userId: m.user_id,
        name: m.display_name,
        nights: nightsOf.get(m.user_id) ?? 0,
        venuesRuled: reigns.find((r) => r.user_id === m.user_id)?.n ?? 0,
        lastHome: usual(homes),
        soberDriver: drove,
        gamesWon: wins.get(m.user_id) ?? 0,
        ...(drinkingBoards() && crew.leaderboard_enabled
          ? { firstDrink: usual(firsts), hydration: myDrinks >= 5 ? Math.round((myWater / myDrinks) * 100) / 100 : null }
          : {}),
      };
    });

    return {
      timeZone,
      totalNights: nights.length,
      weekdays: byWeekday(nights),
      months: byMonth(nights, tonight),
      topVenues: topVenues.map((v) => ({ venueId: v.venueId, name: v.name, visits: v.evenings })),
      streak: crewStreak(allNights, tonight),
      milestones: milestones(allNights.length),
      anniversary: anniversary(nightOf(crew.created_at, timeZone), tonight),
      moments: await crewMoments(ctx, crewId, allNights, nightOf(crew.created_at, timeZone), tonight, timeZone),
      // N-16: all nights together, when the figures above are filtered.
      allNights: allNights.length,
      // N-14: half a year of nights for the calendar; the phone lays the weeks out from its own first weekday.
      tonight,
      calendar: calendarNights(nights, tonight, CALENDAR_WEEKS),
      hoursOut,
      // N-16: what the figures above can be narrowed to.
      filters: filtered.options,
      crewSince: crew.created_at,
      boards,
      honours: everyone.map((m) => {
        const board = boards.find((b) => b.userId === m.user_id);
        const badges: string[] = [];
        if (m.organised >= 3) badges.push("organiser");
        if (m.home_safe >= 5) badges.push("homeSafe");
        if ((board?.soberDriver ?? 0) >= 3) badges.push("soberDriver");
        if (typeof board?.hydration === "number" && board.hydration >= 0.5) badges.push("hydrated");
        if ((board?.venuesRuled ?? 0) >= 1) badges.push("boss");
        if ((wins.get(m.user_id) ?? 0) >= GAME_WINNER_BADGE) badges.push("gameWinner");
        const titles: { period: "week" | "month"; board: "nights" | "games" }[] = [];
        for (const boardName of ["nights", "games"] as const) {
          for (const period of ["week", "month"] as const) if (champions?.[boardName][period].includes(m.user_id)) titles.push({ period, board: boardName });
        }
        if (titles.length) badges.push("champion");
        return { userId: m.user_id, name: m.display_name, joinedAt: m.joined_at, organised: m.organised, homeSafe: m.home_safe, badges, titles };
      }),
    };
  });

  /**
   * N-13, N-16: my habits (usual first drink, pace, usual leaving time) and the nights a venue or a
   * person narrows my figures to. The phone keeps my drinks; the server knows where I was and
   * with whom, so it hands back night keys (my boundary, my time zone) for the phone to filter on.
   */
  app.get<{ Querystring: { venueId?: string; withUserId?: string } }>("/v1/me/stats", async (request) => {
    const user = requireUser(request);
    const filter = z.object({ venueId: z.string().uuid().optional(), withUserId: z.string().uuid().optional() }).parse(request.query);
    const clock = await personalClock(ctx, user.id);
    const keyOf = (at: number) => nightOf(at, clock.timeZone, clock.dayBoundaryHour);
    const venues = await ctx.db.query<{ id: string; name: string }>(
      `select distinct v.id, v.name from check_ins c join venues v on v.id = c.venue_id
       join crew_members m on m.crew_id = v.crew_id and m.user_id = c.user_id
       where c.user_id = $1 and c.verdict = 'accepted' order by v.name`,
      [user.id],
    );
    const people = await sharingPeople(ctx, user.id);
    let nights: Set<string> | null = null;
    const narrow = (keys: Iterable<string>) => {
      const next = new Set(keys);
      nights = nights === null ? next : new Set([...nights].filter((k) => next.has(k)));
    };
    if (filter.venueId) {
      if (!venues.some((v) => v.id === filter.venueId)) throw new HttpError(404, "not_found");
      const visits = await ctx.db.query<{ at: number }>("select at from check_ins where user_id = $1 and venue_id = $2 and verdict = 'accepted'", [user.id, filter.venueId]);
      narrow(visits.map((v) => keyOf(Number(v.at))));
    }
    if (filter.withUserId) {
      if (!people.some((p) => p.userId === filter.withUserId)) throw new HttpError(403, "not_visible");
      const shared = await ctx.db.query<{ starts_at: number; ends_at: number; closed_at: number | null }>(
        `select p.starts_at, p.ends_at, p.closed_at from parties p
         join party_members a on a.party_id = p.id and a.user_id = $1 and a.response = 'going'
         join party_members b on b.party_id = p.id and b.user_id = $2 and b.response = 'going'
         where p.starts_at <= $3`,
        [user.id, filter.withUserId, ctx.now()],
      );
      narrow(shared.flatMap((p) => nightsBetween(Number(p.starts_at), Math.min(Number(p.closed_at ?? p.ends_at), Number(p.ends_at), ctx.now()), keyOf)));
    }
    const only: Set<string> | null = nights;
    return {
      timeZone: clock.timeZone,
      dayBoundaryHour: clock.dayBoundaryHour,
      filters: { venues, people },
      nights: only === null ? null : [...only].sort(),
      habits: await personalHabits(ctx, user.id, clock, only ?? undefined),
      // Nights with the crew, on my own clock; every other night of mine is solo (the phone tells them apart).
      crewNights: (await ownNights(ctx, user.id)).nights.filter((n) => n.withCrew).map((n) => n.key).sort(),
    };
  });

  /**
   * N-15: the crew's month or year as a story. Facts about the crew together, never a drinking
   * ranking: drink and water totals only show where the crew keeps the leaderboard on.
   */
  app.get<{ Params: { id: string }; Querystring: { period?: string; key?: string } }>("/v1/crews/:id/wrapped", async (request) => {
    const user = requireUser(request);
    await assertCrewMember(ctx, request.params.id, user.id);
    const crewId = request.params.id;
    const timeZone = await crewTimeZone(ctx.db, crewId);
    // QOL-02: nights as the person asking counts them.
    const boundary = await dayBoundaryOf(ctx.db, user.id);
    const now = ctx.now();
    const period = z.enum(["month", "year"]).default("month").parse(request.query.period);
    const thisMonth = nightOf(now, timeZone, boundary).slice(0, 7);
    const key = (period === "month" ? z.string().regex(/^\d{4}-\d{2}$/) : z.string().regex(/^\d{4}$/))
      .default(period === "month" ? thisMonth : thisMonth.slice(0, 4))
      .parse(request.query.key);
    const offset = offsetMinutes(Date.parse(`${period === "month" ? key : `${key}-06`}-15T12:00:00Z`), timeZone);
    const from = seasonBounds(period === "month" ? key : `${key}-01`, offset).start;
    const to = period === "month" ? seasonBounds(key, offset).end : seasonBounds(`${Number(key) + 1}-01`, offset).start;

    const keyOf = (at: number) => nightOf(at, timeZone, boundary);
    // The story names parties: a night without a crew is told to the people who were at it.
    const parties = await partiesTogether(ctx.db, crewId, now, from, to, user.id);
    const evenings = nightsTogether(parties, keyOf, from, to);
    const nights = [...new Set(evenings.map((n) => n.key))];
    const ids = [...new Set(evenings.map((n) => n.partyId))];
    const together = parties.filter((p) => ids.includes(p.id));
    // N-37: the story can leave the crew, so people who said no are counted, never named; nor is anyone
    // who left, or came along from another crew.
    const nameable = new Map(
      (
        await ctx.db.query<{ user_id: string; display_name: string }>(
          `select m.user_id, u.display_name from crew_members m join users u on u.id = m.user_id left join profiles p on p.user_id = m.user_id
           where m.crew_id = $1 and coalesce(p.story_opt_out, false) = false`,
          [crewId],
        )
      ).map((m) => [m.user_id, m.display_name]),
    );
    // "Always there": three nights at least, and half of them.
    const regulars = [...nightsPerPerson(evenings)]
      .filter(([userId, n]) => nameable.has(userId) && n >= MIN_HABIT_NIGHTS && n * 2 >= nights.length)
      .map(([userId, n]) => ({ userId, name: nameable.get(userId)!, nights: n }))
      .sort((a, b) => b.nights - a.nights || a.name.localeCompare(b.name));
    const homeSafe = ids.length
      ? (await ctx.db.query<{ n: number }>("select count(*)::int as n from party_members where party_id = any($1::uuid[]) and response = 'going' and home_safe_at is not null", [ids]))[0]!.n
      : 0;
    const visits = await ctx.db.query<{ venue_id: string; name: string; at: number }>(
      `select c.venue_id, v.name, c.at from check_ins c join venues v on v.id = c.venue_id and v.crew_id = $1 and v.kind <> 'home'
       join crew_members m on m.crew_id = $1 and m.user_id = c.user_id
       where c.verdict = 'accepted' and c.private = false and c.at >= $2 and c.at < $3`,
      [crewId, from, to],
    );
    const venues = eveningsByVenue(visits, keyOf);
    const favourite = ahead(venues, (v) => v.evenings);
    const quote = ids.length
      ? (
          await ctx.db.query<{ text: string; said_by: string | null; votes: number }>(
            `select q.text, q.said_by, (select count(*)::int from party_quote_votes v where v.quote_id = q.id) as votes
             from party_quotes q where q.party_id = any($1::uuid[]) order by votes desc, q.created_at limit 1`,
            [ids],
          )
        )[0]
      : undefined;
    const crew = (await ctx.db.query<{ leaderboard_enabled: boolean }>("select leaderboard_enabled from crews where id = $1", [crewId]))[0]!;
    const showDrinks = drinkingBoards() && crew.leaderboard_enabled && ids.length > 0;
    const totals = showDrinks
      ? (
          await ctx.db.query<{ drinks: number; water: number }>(
            `select (select count(*)::int from drinks where party_id = any($1::uuid[]) and deleted_at is null and consumed_at >= $2 and consumed_at < $3 and ${holdsAlcohol()}) as drinks,
                    (select count(*)::int from water where party_id = any($1::uuid[]) and deleted_at is null and at >= $2 and at < $3) as water`,
            [ids, from, to],
          )
        )[0]
      : undefined;
    const weekdays = byWeekday(nights);
    const busiest = nights.length >= MIN_WEEKDAY_NIGHTS ? ahead(weekdays.map((n, day) => ({ n, day })).sort((a, b) => b.n - a.n), (d) => d.n) : null;
    const biggest = together.length > 1 ? ahead([...together].sort((a, b) => b.people.size - a.people.size), (p) => p.people.size) : null;
    const nameOf = async (id: string | null) =>
      id ? ((await ctx.db.query<{ display_name: string }>("select display_name from users where id = $1", [id]))[0]?.display_name ?? null) : null;
    return {
      period,
      key,
      nights: nights.length,
      parties: together.length,
      venuesVisited: venues.length,
      topVenue: favourite && favourite.evenings >= MIN_FAVOURITE_NIGHTS ? { name: favourite.name, visits: favourite.evenings } : null,
      regulars: regulars.slice(0, 3),
      homeSafe,
      busiestWeekday: busiest ? busiest.day + 1 : null,
      biggestNight: biggest ? { name: biggest.name, at: biggest.startsAt, people: biggest.people.size } : null,
      quote: quote ? { text: quote.text, saidBy: await nameOf(quote.said_by), votes: quote.votes } : null,
      ...(totals ? { drinks: totals.drinks, water: totals.water } : {}),
    };
  });

  /** N-09: the crew's prices at a bar: the median of each person's latest price, per drink, from the last 180 days. */
  app.get<{ Params: { id: string } }>("/v1/venues/:id/prices", async (request) => {
    const user = requireUser(request);
    const venue = (await ctx.db.query<{ crew_id: string }>("select crew_id from venues where id = $1", [request.params.id]))[0];
    if (!venue) throw new HttpError(404, "not_found");
    await assertCrewMember(ctx, venue.crew_id, user.id);
    const rows = await ctx.db.query<{ kind: string; amount: number; currency: string }>(
      "select kind, amount, currency from venue_prices where venue_id = $1 and at > $2",
      [request.params.id, ctx.now() - 180 * 86_400_000],
    );
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const key = `${r.kind}|${r.currency}`;
      groups.set(key, [...(groups.get(key) ?? []), r.amount]);
    }
    // N-09: every price ever noted here, and the last change, flagged when it is recent.
    const history = await ctx.db.query<{ kind: string; amount: number; currency: string; at: number }>(
      "select kind, amount, currency, at from venue_price_history where venue_id = $1 order by at",
      [request.params.id],
    );
    return {
      prices: [...groups.entries()].map(([key, amounts]) => {
        const [kind, currency] = key.split("|") as [string, string];
        const sorted = [...amounts].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
        const points = history.filter((h) => h.kind === kind && h.currency === currency);
        const change = priceChange(points, ctx.now());
        return {
          kind,
          currency,
          amount: median,
          reports: amounts.length,
          change,
          history: points.slice(-10).reverse().map((p) => ({ amount: p.amount, at: Number(p.at) })),
        };
      }),
    };
  });

  app.put<{ Params: { id: string } }>("/v1/venues/:id/prices", async (request) => {
    const user = requireUser(request);
    const venue = (await ctx.db.query<{ crew_id: string }>("select crew_id from venues where id = $1", [request.params.id]))[0];
    if (!venue) throw new HttpError(404, "not_found");
    await assertCrewMember(ctx, venue.crew_id, user.id);
    const input = z
      .object({ kind: z.string().min(1).max(30), amount: z.number().int().positive().max(100_000), currency: z.string().regex(/^[A-Z]{3}$/) })
      .parse(request.body);
    await ctx.db.transaction(async (tx) => {
      await tx.query(
        `insert into venue_prices (venue_id, user_id, kind, amount, currency, at) values ($1, $2, $3, $4, $5, $6)
         on conflict (venue_id, user_id, kind) do update set amount = excluded.amount, currency = excluded.currency, at = excluded.at`,
        [request.params.id, user.id, input.kind, input.amount, input.currency, ctx.now()],
      );
      // N-09: the history keeps every note; the row above is only each person's latest.
      await tx.query("insert into venue_price_history (id, venue_id, user_id, kind, amount, currency, at) values ($1, $2, $3, $4, $5, $6, $7)", [
        randomUUID(),
        request.params.id,
        user.id,
        input.kind,
        input.amount,
        input.currency,
        ctx.now(),
      ]);
    });
    return { ok: true };
  });

  /** N-12: what a venue is to the crew: visits, nights, people, and its best nights. */
  app.get<{ Params: { id: string } }>("/v1/venues/:id/stats", async (request) => {
    const user = requireUser(request);
    const venue = (await ctx.db.query<{ crew_id: string }>("select crew_id from venues where id = $1", [request.params.id]))[0];
    if (!venue) throw new HttpError(404, "not_found");
    await assertCrewMember(ctx, venue.crew_id, user.id);
    const timeZone = await crewTimeZone(ctx.db, venue.crew_id);
    // QOL-02: nights as the person asking counts them.
    const boundary = await dayBoundaryOf(ctx.db, user.id);
    const checkIns = await ctx.db.query<{ id: string; user_id: string; at: number }>(
      "select id, user_id, at from check_ins where venue_id = $1 and verdict = 'accepted' and private = false",
      [request.params.id],
    );
    const nights = new Map<string, Set<string>>();
    for (const c of checkIns) {
      const night = nightOf(c.at, timeZone, boundary);
      nights.set(night, (nights.get(night) ?? new Set()).add(c.user_id));
    }
    // Drinks logged while someone was checked in here. Left open, a stay ends with its party; closed by the
    // next check-in, maybe days later, it still lasts twelve hours at most.
    const stayDrinks = await ctx.db.query<{ check_in_id: string; kind: string; alcoholic: boolean }>(
      `select c.id as check_in_id, d.kind, ${holdsAlcohol("d")} as alcoholic from check_ins c left join parties p on p.id = c.party_id
       join drinks d on d.user_id = c.user_id and d.deleted_at is null
         and d.consumed_at between c.at and least(coalesce(c.ended_at, p.closed_at, p.ends_at, c.at + 43200000), c.at + 43200000)
       where c.venue_id = $1 and c.verdict = 'accepted' and c.private = false`,
      [request.params.id],
    );
    // A stay with nothing logged says nothing about what people drink here, and two do not make an average.
    const stays = new Map<string, { kinds: string[]; drinks: number }>();
    for (const d of stayDrinks) {
      const stay = stays.get(d.check_in_id) ?? { kinds: [], drinks: 0 };
      stay.kinds.push(d.kind);
      if (d.alcoholic) stay.drinks += 1;
      stays.set(d.check_in_id, stay);
    }
    const known = stays.size >= MIN_HABIT_NIGHTS ? [...stays.values()] : [];
    // N-12: average spend per visit, the drinks of each stay at the crew's prices here.
    const priceRows = await ctx.db.query<{ kind: string; amount: number; currency: string }>(
      "select kind, amount, currency from venue_prices where venue_id = $1 and at > $2",
      [request.params.id, ctx.now() - 180 * 86_400_000],
    );
    const averageSpend = spendPerVisit(known.map((stay) => stay.kinds), priceRows);
    const best = [...nights.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 3);
    return {
      visits: checkIns.length,
      nights: nights.size,
      people: new Set(checkIns.map((c) => c.user_id)).size,
      averageDrinks: known.length ? Math.round((known.reduce((sum, stay) => sum + stay.drinks, 0) / known.length) * 10) / 10 : null,
      averageSpend,
      bestNights: best.map(([night, people]) => ({ night, people: people.size })),
    };
  });
}
