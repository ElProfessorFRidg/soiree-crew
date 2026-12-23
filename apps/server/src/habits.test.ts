import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { calendarNights, nightsBetween, outings, usualTime } from "./stats";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let db: Db;
let app: FastifyInstance;
let sealer: Sealer;
// Saturday 7 November 2026, 22:00 in Paris.
const clock = Date.UTC(2026, 10, 7, 21, 0);

beforeEach(async () => {
  db = await connectPglite();
  await migrate(db);
  sealer = new Sealer(randomBytes(32).toString("base64"));
  app = await buildApp({ db, sealer, live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}
async function crew(...names: string[]) {
  const users = await Promise.all(names.map(account));
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: users[0]!.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: users[0]!.auth })).json() as { code: string };
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });
  return { users, crewId };
}
/** A past party, written straight to the tables so its times are free. */
async function night(crewId: string, startsAt: number, going: User[], tripUntil?: number): Promise<string> {
  const id = randomUUID();
  await db.query("insert into parties (id, crew_id, name, mood, kind, starts_at, ends_at, created_by, created_at) values ($1, $2, 'Soir', 'party', $6, $3, $4, $5, $3)", [
    id,
    crewId,
    startsAt,
    tripUntil ?? startsAt + 6 * HOUR,
    going[0]!.id,
    tripUntil ? "trip" : "party",
  ]);
  for (const u of going) await db.query("insert into party_members (party_id, user_id, response) values ($1, $2, 'going')", [id, u.id]);
  return id;
}
async function drink(user: User, partyId: string | null, at: number): Promise<void> {
  await db.query("insert into drinks (id, user_id, party_id, kind, preset_id, sealed, consumed_at, logged_at, updated_at) values ($1, $2, $3, 'pint', 'm-pint', $5, $4, $4, $4)", [
    randomUUID(),
    user.id,
    partyId,
    at,
    sealer.seal({ volumeMl: 500, abv: 0.05, withFood: false, name: null }),
  ]);
}
const homeSafe = (user: User, partyId: string, at: number) => db.query("update party_members set home_safe_at = $2 where party_id = $1 and user_id = $3", [partyId, at, user.id]);
async function checkIn(user: User, venueId: string, partyId: string | null, at: number, endedAt: number | null): Promise<void> {
  await db.query(
    `insert into check_ins (id, user_id, venue_id, party_id, at, ended_at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
     values ($1, $2, $3, $4, $5, $6, $5, 'accepted', 0, '[]', 1, 'h', $5)`,
    [randomUUID(), user.id, venueId, partyId, at, endedAt],
  );
}
async function venue(owner: User, crewId: string, name: string): Promise<string> {
  const id = randomUUID();
  await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: owner.auth, payload: { id, name, kind: "bar", lat: 48.85, lng: 2.35 } });
  return id;
}
const paris = (at: number) => (new Date(at).getUTCMonth() >= 3 && new Date(at).getUTCMonth() <= 9 ? 120 : 60);

describe("habit helpers (N-13, N-14)", () => {
  it("takes the usual leaving time on the night's clock, so 11 pm and 2 am give 0:30", () => {
    const at = (h: number) => Date.UTC(2026, 10, 7, h - 1, 0); // Paris is UTC+1 in November
    expect(usualTime([at(23), at(26)], paris, 6)).toBe(12 * 60 + 30);
    expect(usualTime([at(23), at(24 + 2), at(24 + 3)], paris, 6)).toBe(14 * 60);
    expect(usualTime([], paris, 6)).toBeNull();
  });
  it("splits a trip's activity into stretches and keeps one night's check-in whole", () => {
    const t = Date.UTC(2026, 10, 7, 20);
    const spans = outings([
      { key: "trip", from: t, to: t },
      { key: "trip", from: t + HOUR, to: t + 5 * HOUR },
      { key: "trip", from: t + DAY, to: t + DAY + 3 * HOUR },
      { key: "party", from: t, to: t + 2 * HOUR },
    ]);
    expect(spans.map((s) => [s.key, (s.last - s.first) / HOUR])).toEqual([
      ["trip", 5],
      ["trip", 3],
      ["party", 2],
    ]);
  });
  it("lists the calendar's nights and every night of a trip", () => {
    expect(calendarNights(["2026-11-07", "2026-11-07", "2026-05-01", "2026-10-31"], "2026-11-08", 26)).toEqual([
      { night: "2026-10-31", count: 1 },
      { night: "2026-11-07", count: 2 },
    ]);
    const key = (at: number) => new Date(at).toISOString().slice(0, 10);
    expect(nightsBetween(Date.UTC(2026, 10, 6, 20), Date.UTC(2026, 10, 9, 3), key)).toEqual(["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"]);
  });
});

describe("crew habits (N-14, N-16)", () => {
  it("adds the calendar and hours out, and filters by venue and by person without touching the streak", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const zinc = await venue(jade, crewId, "Le Zinc");
    // Two nights a week apart: the Zinc with Malik, then elsewhere with Inès.
    const first = clock - 7 * DAY;
    const p1 = await night(crewId, first, [jade, malik]);
    const p2 = await night(crewId, clock - HOUR, [jade, ines]);
    await checkIn(malik, zinc, p1, first, first + 3 * HOUR);
    await drink(jade, p1, first + HOUR);
    await db.query("update party_members set home_safe_at = $2 where party_id = $1 and user_id = $3", [p1, first + 5 * HOUR, jade.id]);
    await drink(ines, p2, clock - HOUR);
    await drink(ines, p2, clock + HOUR / 2);
    await drink(jade, p2, clock);

    type Stats = { totalNights: number; streak: { current: number }; calendar: { night: string; count: number }[]; hoursOut: { total: number; perNight: number | null; nights: number }; filters: { venues: { id: string }[]; people: { userId: string }[] } };
    const get = async (u: User, query = "") => (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/stats${query}`, headers: u.auth })).json() as Stats;

    const all = await get(jade);
    expect(all.totalNights).toBe(2);
    expect(all.calendar).toEqual([
      { night: "2026-10-31", count: 1 },
      { night: "2026-11-07", count: 1 },
    ]);
    expect(all.hoursOut).toEqual({ total: 6.5, perNight: 3.3, nights: 2 });
    expect(all.filters.venues.map((v) => v.id)).toEqual([zinc]);
    expect(all.filters.people.map((p) => p.userId).sort()).toEqual([malik.id, ines.id].sort());

    const atZinc = await get(jade, `?venueId=${zinc}`);
    expect(atZinc.totalNights).toBe(1);
    expect(atZinc.hoursOut.total).toBe(5);
    expect(atZinc.streak.current).toBe(all.streak.current);
    const withInes = await get(jade, `?userId=${ines.id}`);
    expect(withInes.calendar).toEqual([{ night: "2026-11-07", count: 1 }]);

    // Inès keeps her nights to herself: nobody can filter by her any more.
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: ines.auth, payload: { audiences: { nights: "me" } } });
    expect((await get(jade)).filters.people.map((p) => p.userId)).toEqual([malik.id]);
    expect((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/stats?userId=${ines.id}`, headers: jade.auth })).statusCode).toBe(403);
  });
});

describe("nights together (N-14, RANK-05)", () => {
  type Stats = { totalNights: number; streak: { current: number }; calendar: { night: string; count: number }[]; boards: { userId: string; nights: number; lastHome: number | null; firstDrink: number | null }[] };
  const get = async <T>(user: User, path: string) => (await app.inject({ method: "GET", url: path, headers: user.auth })).json() as T;
  const boardOf = async (user: User, crewId: string, period = "all") =>
    new Map((await get<{ rows: { userId: string; value: number }[] }>(user, `/v1/crews/${crewId}/leaderboard?metric=nights&period=${period}`)).rows.map((r) => [r.userId, r.value]));

  it("takes two people who came: a yes is not enough, and every figure agrees", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    await night(crewId, clock - 4 * DAY, users);
    const alone = await night(crewId, clock - 3 * DAY, users);
    await drink(jade, alone, clock - 3 * DAY);
    const real = await night(crewId, clock - DAY, users);
    await drink(jade, real, clock - DAY + HOUR);
    await db.query("insert into photos (id, party_id, user_id, width, height, bytes, created_at) values ($1, $2, $3, 100, 100, 10, $4)", [randomUUID(), real, malik.id, clock]);

    const stats = await get<Stats>(jade, `/v1/crews/${crewId}/stats`);
    expect(stats.totalNights).toBe(1);
    expect(stats.calendar).toEqual([{ night: "2026-11-06", count: 1 }]);
    const nights = users.map((u) => stats.boards.find((b) => b.userId === u.id)!.nights);
    expect(nights).toEqual([1, 1, 0]);
    const board = await boardOf(jade, crewId);
    expect(users.map((u) => board.get(u.id))).toEqual(nights);
    expect((await get<{ nights: number }>(ines, `/v1/crews/${crewId}/wrapped?period=year&key=2026`)).nights).toBe(1);
  });

  it.each(["last_activity_at", "arrived_at", "home_safe_at", "water", "check_in", "round", "expense", "game"])("takes %s as a sign that someone came", async (trace) => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const at = clock - DAY;
    const party = await night(crewId, at, users);
    await drink(jade, party, at + HOUR);
    const id = randomUUID();
    if (trace.endsWith("_at")) await db.query(`update party_members set ${trace} = $2 where party_id = $1 and user_id = $3`, [party, at + HOUR, malik.id]);
    if (trace === "water") await db.query("insert into water (id, user_id, party_id, at, updated_at) values ($1, $2, $3, $4, $4)", [id, malik.id, party, at]);
    if (trace === "check_in") await checkIn(malik, await venue(jade, crewId, "Le Zinc"), party, at, null);
    if (trace === "round") await db.query("insert into rounds (id, party_id, payer_id, amount, currency, member_ids, created_at) values ($1, $2, $3, 900, 'EUR', $4, $5)", [id, party, jade.id, JSON.stringify([malik.id]), at]);
    if (trace === "expense") {
      await db.query("insert into pools (id, crew_id, name, currency, created_by, created_at) values ($1, $2, 'Soir', 'EUR', $3, $4)", [id, crewId, jade.id, at]);
      await db.query("insert into expenses (id, pool_id, payer_id, amount, currency, description, split, created_by, created_at, party_id) values ($1, $1, $2, 900, 'EUR', 'x', '{}', $2, $3, $4)", [id, malik.id, at, party]);
    }
    if (trace === "game") {
      await db.query("insert into game_results (id, crew_id, party_id, game_id, players, members, played_at, created_at) values ($1, $2, $3, 'fuse', 2, 2, $4, $4)", [id, crewId, party, at]);
      await db.query("insert into game_result_members (result_id, user_id, penalties) values ($1, $2, 0)", [id, malik.id]);
    }
    expect((await get<Stats>(jade, `/v1/crews/${crewId}/stats`)).totalNights).toBe(1);
  });

  it("counts each night of a trip that left a trace, which keeps the streak", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    // From Saturday 24 October to Monday 2 November, 20:00 in Paris: two weeks of the calendar, one trip.
    const start = Date.UTC(2026, 9, 24, 18);
    const trip = await night(crewId, start, users, start + 9 * DAY);
    for (const [u, day] of [
      [jade, 0],
      [malik, 1],
      [jade, 1],
      [malik, 8],
    ] as const) await drink(u, trip, start + day * DAY + 4 * HOUR);
    // Inès only put photos in the album once home: she was there, on a night nobody can name.
    await db.query("insert into photos (id, party_id, user_id, width, height, bytes, created_at) values ($1, $2, $3, 100, 100, 10, $4)", [randomUUID(), trip, ines.id, clock]);
    const stats = await get<Stats>(jade, `/v1/crews/${crewId}/stats`);
    expect(stats.calendar.map((c) => c.night)).toEqual(["2026-10-24", "2026-10-25", "2026-11-01"]);
    expect([stats.totalNights, stats.streak.current]).toEqual([3, 2]);
    const board = await boardOf(jade, crewId);
    expect(users.map((u) => board.get(u.id))).toEqual([2, 2, 1]);
    const november = await boardOf(jade, crewId, "month");
    expect(users.map((u) => november.get(u.id))).toEqual([0, 1, 0]);
    expect((await get<{ nights: number }>(jade, `/v1/crews/${crewId}/wrapped?period=month&key=2026-11`)).nights).toBe(1);
  });

  it("takes the usual first drink and way home from three nights, and forgets a late 'home safe' (RANK-05)", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    // Each night starts at 21:00 and ends at 3:00 in Paris; Jade is home at 1:00, 2:00, 3:00, then taps "home" at 17:00.
    for (const [days, first, home] of [
      [4, 0, 4],
      [3, 0, 5],
      [2, 5, 6],
      [1, 14.5, 20],
    ] as const) {
      const at = Date.UTC(2026, 10, 6, 20) - days * DAY;
      const party = await night(crewId, at, users);
      if (first < 6) await drink(jade, party, at + first * HOUR);
      await homeSafe(jade, party, at + home * HOUR);
      if (days > 2) await homeSafe(malik, party, at + 4 * HOUR);
    }
    const boards = (await get<Stats>(jade, `/v1/crews/${crewId}/stats`)).boards;
    const of = (u: User) => boards.find((b) => b.userId === u.id)!;
    expect(of(jade)).toMatchObject({ lastHome: 14 * 60, firstDrink: 9 * 60 });
    expect(of(malik)).toMatchObject({ lastHome: null, firstDrink: null });
  });
});

describe("my habits and filters (N-13, N-16)", () => {
  type Mine = {
    nights: string[] | null;
    habits: { nights: number; usualLeaving: number | null; usualFirstDrink: number | null; usualPacePerHour: number | null };
    filters: { venues: { id: string }[]; people: { userId: string }[] };
    crewNights: string[];
  };
  const mine = async (user: User, query = "") => (await app.inject({ method: "GET", url: `/v1/me/stats${query}`, headers: user.auth })).json() as Mine;

  it("does not make a habit of one evening, nor of two", async () => {
    const { users } = await crew("jade");
    const jade = users[0]!;
    for (const [days, nights] of [
      [1, 1],
      [2, 2],
    ] as const) {
      for (const h of [0, 1, 2]) await drink(jade, null, clock - days * DAY + h * HOUR);
      expect((await mine(jade)).habits).toEqual({ nights, usualFirstDrink: null, usualPacePerHour: null, usualLeaving: null });
    }
    await drink(jade, null, clock - 3 * DAY);
    // Three first drinks at 22:00, but only two evenings with a pace.
    expect((await mine(jade)).habits).toMatchObject({ nights: 3, usualFirstDrink: 10 * 60, usualPacePerHour: null });
  });

  it("reads three drinks over two hours as one an hour, and a way home only where there was one", async () => {
    const { users, crewId } = await crew("jade");
    const jade = users[0]!;
    const zinc = await venue(jade, crewId, "Le Zinc");
    for (const days of [1, 2, 3]) {
      const at = clock - days * DAY;
      for (const h of [0, 1, 2]) await drink(jade, null, at + h * HOUR);
      // Never checked out: where she stopped is unknown.
      await checkIn(jade, zinc, null, at, null);
    }
    expect((await mine(jade)).habits).toMatchObject({ nights: 3, usualPacePerHour: 1, usualLeaving: null });
    await db.query("update check_ins set ended_at = at + $1", [3 * HOUR]);
    expect((await mine(jade)).habits.usualLeaving).toBe(13 * 60);
  });

  it("counts an after-party that runs past the day boundary as one night", async () => {
    const { users, crewId } = await crew("aubin");
    const me = users[0]!;
    // Three Saturdays from 22:00 in Paris until 7:30, an hour and a half past the boundary, without a break of four hours.
    for (const week of [0, 1, 2]) {
      const start = Date.UTC(2026, 9, 31, 21, 0) - week * 7 * DAY - (week ? HOUR : 0);
      const party = await night(crewId, start, [me]);
      for (const h of [0, 3, 6, 9.5]) await drink(me, h < 6 ? party : null, start + h * HOUR);
      await homeSafe(me, party, start + 10 * HOUR);
    }
    const { habits, crewNights } = await mine(me);
    expect(habits.nights).toBe(3);
    expect(habits.usualLeaving).toBe(20 * 60);
    expect(crewNights).toEqual(["2026-10-17", "2026-10-24", "2026-10-31"]);
  });

  it("gives the usual leaving time and the nights a venue or a person narrows to", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const zinc = await venue(jade, crewId, "Le Zinc");
    // Three Saturdays at the Zinc with Malik, from 21:00 (first drink 21:30), home at 1:00.
    const saturdays = [Date.UTC(2026, 9, 17, 19), Date.UTC(2026, 9, 24, 19), Date.UTC(2026, 9, 31, 20)];
    for (const at of saturdays) {
      const party = await night(crewId, at, [jade, malik]);
      await checkIn(jade, zinc, party, at, at + 2 * HOUR);
      await drink(jade, party, at + HOUR / 2);
      await drink(jade, party, at + 2 * HOUR);
      await homeSafe(jade, party, at + 4 * HOUR);
    }
    // Three more elsewhere, from 22:00, left at 3:00.
    const quai = await venue(malik, crewId, "Le Quai");
    for (const day of [3, 4, 5]) {
      const at = Date.UTC(2026, 10, day, 21);
      await drink(jade, null, at);
      await checkIn(jade, quai, null, at, at + 5 * HOUR);
    }
    const all = await mine(jade);
    expect(all.nights).toBeNull();
    expect(all.habits.nights).toBe(6);
    // Between 1:00 and 3:00: 2:00, i.e. 14 hours after noon.
    expect(all.habits.usualLeaving).toBe(14 * 60);
    expect(all.filters.venues.map((v) => v.id)).toEqual([quai, zinc]);
    expect(all.filters.people.map((p) => p.userId)).toEqual([malik.id]);

    const atZinc = await mine(jade, `?venueId=${zinc}`);
    expect(atZinc.nights).toEqual(["2026-10-17", "2026-10-24", "2026-10-31"]);
    expect(atZinc.habits).toMatchObject({ nights: 3, usualLeaving: 13 * 60, usualFirstDrink: 9 * 60 + 30 });
    expect((await mine(jade, `?withUserId=${malik.id}`)).nights).toEqual(["2026-10-17", "2026-10-24", "2026-10-31"]);

    const stranger = await account("stranger");
    expect((await app.inject({ method: "GET", url: `/v1/me/stats?withUserId=${stranger.id}`, headers: jade.auth })).statusCode).toBe(403);

    // N-13: the profile says the same thing, from the same figures.
    const profile = (await app.inject({ method: "GET", url: `/v1/users/${jade.id}/profile`, headers: malik.auth })).json() as { sections: { drinks?: Record<string, unknown> } };
    const { usualFirstDrink, usualPacePerHour, usualLeaving } = all.habits;
    expect(usualFirstDrink).toBe(9 * 60 + 45);
    expect(profile.sections.drinks).toMatchObject({ usualFirstDrink, usualPacePerHour, usualLeaving });
  });
});
