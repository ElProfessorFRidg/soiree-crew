import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { sweepBosses } from "./bossSweep";
import type { Context } from "./context";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { championsOf } from "./routes/leaderboards";

const MIN = 60_000;
const ZINC = { lat: 48.8566, lng: 2.3522 };
let clock = Date.UTC(2026, 10, 6, 21, 0);
let db: Db;
let ctx: Context;
let app: FastifyInstance;

beforeEach(async () => {
  clock = Date.UTC(2026, 10, 6, 21, 0);
  db = await connectPglite();
  await migrate(db);
  ctx = { db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" };
  app = await buildApp(ctx);
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };

async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as {
    user: { id: string };
    token: string;
  };
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}

async function setup(...names: string[]) {
  const users = await Promise.all(names.map(account));
  const admin = users[0]!;
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: admin.auth, payload: { name: "Les Quais" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: admin.auth })).json() as { code: string };
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });
  const venueId = randomUUID();
  await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: admin.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", ...ZINC } });
  const partyId = randomUUID();
  await app.inject({
    method: "POST",
    url: "/v1/parties",
    headers: admin.auth,
    payload: { id: partyId, crewId, name: "Samedi", mood: "party", kind: "party", startsAt: clock - 30 * MIN, endsAt: clock + 8 * 60 * MIN },
  });
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: u.auth, payload: { response: "going" } });
  return { users, crewId, venueId, partyId };
}

async function checkIn(user: User, venueId: string, fix: Partial<{ lat: number; lng: number; accuracy: number; mocked: boolean }> = {}) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/checkins",
    headers: user.auth,
    payload: { id: randomUUID(), venueId, lat: ZINC.lat + 0.00011, lng: ZINC.lng + 0.00007, accuracy: 15, mocked: false, deviceNow: clock, ...fix },
  });
  return res.json() as { id: string; verdict: string; reason: string | null; takeover: { bossId: string | null; takenFrom: string | null } | null };
}

describe("check-ins and territories", () => {
  it("accepts a real check-in, rejects a faked one, and never stores raw coordinates", async () => {
    const { users, venueId } = await setup("jade", "malik");
    expect((await checkIn(users[0]!, venueId)).verdict).toBe("accepted");
    const fake = await checkIn(users[1]!, venueId, { lat: ZINC.lat, lng: ZINC.lng, mocked: true });
    expect(fake.verdict).toBe("unverified");
    const columns = await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_name = 'check_ins'");
    expect(columns.map((c) => c.column_name)).not.toContain("lat");
    expect(JSON.stringify(fake)).not.toContain("mocked");
  });

  it("lets someone checked in at the same bar confirm an unverified check-in, and nobody else (AC-04)", async () => {
    const { users, venueId } = await setup("jade", "malik", "theo");
    const [jade, malik, theo] = users as [User, User, User];
    const doubtful = await checkIn(malik, venueId, { mocked: true });
    expect(doubtful.verdict).toBe("unverified");
    const confirm = (user: User) => app.inject({ method: "POST", url: `/v1/checkins/${doubtful.id}/confirm`, headers: user.auth });

    expect((await confirm(theo)).statusCode).toBe(403);
    expect((await confirm(malik)).statusCode).toBe(403);

    clock += 10 * MIN;
    await checkIn(jade, venueId);
    const venue = (await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: jade.auth })).json() as { toConfirm: { id: string; name: string }[] };
    expect(venue.toConfirm.map((c) => c.id)).toEqual([doubtful.id]);
    expect((await confirm(jade)).statusCode).toBe(200);
    const row = await db.query<{ verdict: string; corroborated: boolean }>("select verdict, corroborated from check_ins where id = $1", [doubtful.id]);
    expect(row[0]).toEqual({ verdict: "accepted", corroborated: true });
    expect((await confirm(jade)).statusCode).toBe(409);
  });

  it("refuses a confirmation from someone who arrived long after (AC-04)", async () => {
    const { users, venueId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const doubtful = await checkIn(malik, venueId, { mocked: true });
    clock += 2 * 60 * MIN;
    await checkIn(jade, venueId);
    expect((await app.inject({ method: "POST", url: `/v1/checkins/${doubtful.id}/confirm`, headers: jade.auth })).statusCode).toBe(403);
  });

  it("ranks crews playing the same bar without naming the others (TER-07)", async () => {
    const mine = await setup("jade");
    const theirs = await setup("theo");
    const other = await setup("ines");
    // A third crew's bar 2 km away does not count.
    await app.inject({ method: "POST", url: `/v1/crews/${other.crewId}/venues`, headers: other.users[0]!.auth, payload: { id: randomUUID(), name: "Ailleurs", kind: "bar", lat: ZINC.lat + 0.02, lng: ZINC.lng } });
    const rivalry = async () => {
      const res = await app.inject({ method: "GET", url: `/v1/venues/${mine.venueId}`, headers: mine.users[0]!.auth });
      expect(res.body).not.toContain(theirs.crewId);
      return (res.json() as { rivalry: { crews: number; myRank: number; myPoints: number; leaderPoints: number } | null }).rivalry;
    };
    // No rivalry before the first point of the season: nobody is ahead with 0.
    expect(await rivalry()).toBeNull();
    await db.query("update venues set is_hq = true where id = $1", [theirs.venueId]);
    await checkIn(theirs.users[0]!, theirs.venueId);
    clock += 16 * MIN;
    const scored = (await rivalry())!;
    expect(scored).toMatchObject({ crews: 3, myRank: 2, myPoints: 0 });
    expect(scored.leaderPoints).toBeGreaterThan(0);
  });

  it("says 'not here' when the phone is far from the venue", async () => {
    const { users, venueId } = await setup("jade");
    expect((await checkIn(users[0]!, venueId, { lat: 48.9 })).verdict).toBe("not_here");
  });

  it("crowns a boss once the check-in vests and reports the takeover", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik", "ines");
    // The crew's HQ counts from the first night (TER-11); other venues wait for a second night.
    await db.query("update venues set is_hq = true where id = $1", [venueId]);
    const jade = await checkIn(users[0]!, venueId);
    const malik = await checkIn(users[1]!, venueId);
    clock += 170 * MIN;
    // "Still here" proofs: without them, time stops counting 20 min after the last proof.
    for (const [user, c] of [
      [users[0]!, jade],
      [users[1]!, malik],
    ] as const) {
      await app.inject({ method: "POST", url: `/v1/checkins/${c.id}/proof`, headers: user.auth, payload: { lat: ZINC.lat + 0.0001, lng: ZINC.lng, accuracy: 10, mocked: false, deviceNow: clock } });
    }
    clock += 5 * MIN;
    await checkIn(users[2]!, venueId);
    clock += 20 * MIN;
    // Ines's check-in vests and re-scores the venue: three people present, so the organiser bonus applies.
    await checkIn(users[2]!, venueId);
    const map = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/venues`, headers: users[0]!.auth })).json() as {
      venues: { bossId: string | null; myPoints: number; explored: boolean; hereNow: number }[];
    };
    expect(map.venues[0]!.explored).toBe(true);
    // Jade: check-in 10 + 3 h 18 + organiser 12 (3 people) + discovery 20.
    expect(map.venues[0]!.myPoints).toBe(60);
    expect(map.venues[0]!.bossId).toBe(users[0]!.id);
    const page = (await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: users[1]!.auth })).json() as { top: { points: number }[] };
    expect(page.top[0]!.points).toBe(60);
  });

  it("gives no territory points at a new venue until two members came on two nights (TER-11)", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    const points = async () =>
      ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/venues`, headers: users[0]!.auth })).json() as { venues: { myPoints: number }[] }).venues[0]!.myPoints;
    await checkIn(users[0]!, venueId);
    await checkIn(users[1]!, venueId);
    clock += 60 * MIN;
    await checkIn(users[0]!, venueId);
    expect(await points()).toBe(0);
    clock += 24 * 60 * MIN;
    await checkIn(users[1]!, venueId);
    expect(await points()).toBeGreaterThan(0);
  });

  it("does not count me among the friends at the bar I am in (QOL-17)", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const here = async (user: User) => {
      const { venues } = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/venues`, headers: user.auth })).json() as { venues: { hereNow: number; othersHere: number }[] };
      return [venues[0]!.hereNow, venues[0]!.othersHere];
    };
    await checkIn(jade, venueId);
    expect([await here(jade), await here(malik)]).toEqual([
      [1, 0],
      [1, 1],
    ]);
    await checkIn(malik, venueId);
    expect(await here(jade)).toEqual([2, 1]);
  });

  it("names the same boss on the map, the titles and the stats once a lone check-in vests (TER-04)", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    await db.query("update venues set is_hq = true where id = $1", [venueId]);
    await sweepBosses(ctx);
    await checkIn(jade, venueId);
    const bosses = async () => {
      const get = async (path: string) => (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/${path}`, headers: malik.auth })).json();
      const map = (await get("venues")) as { venues: { bossId: string | null }[] };
      const titles = (await get("titles")) as { rows: { userId: string; ruled: number }[] };
      const stats = (await get("stats")) as { boards: { userId: string; venuesRuled: number }[] };
      return [map.venues[0]!.bossId, titles.rows.find((r) => r.ruled > 0)?.userId ?? null, stats.boards.find((b) => b.venuesRuled > 0)?.userId ?? null];
    };
    const told = async () => (await db.query<{ user_id: string }>("select user_id from notifications where kind = 'takeover'")).length;
    clock += 10 * MIN;
    await sweepBosses(ctx);
    expect(await bosses()).toEqual([null, null, null]);
    clock += 6 * MIN;
    await sweepBosses(ctx);
    expect(await bosses()).toEqual([jade.id, jade.id, jade.id]);
    const once = await told();
    expect(once).toBeGreaterThan(0);
    clock += MIN;
    await sweepBosses(ctx);
    expect(await told()).toBe(once);
    expect(await db.query("select 1 from reigns")).toHaveLength(1);
  });

  it("settles a check-in of the last minutes of a season in that season, and finds the ones a restart missed (TER-04)", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    await db.query("update venues set is_hq = true where id = $1", [venueId]);
    // 5:43 in Paris: it vests at 5:58, and the season ends at 6:00.
    clock = Date.UTC(2026, 11, 1, 4, 43);
    await checkIn(users[0]!, venueId);
    clock += 25 * MIN;
    await sweepBosses(ctx);
    expect(await db.query("select user_id, season from reigns")).toEqual([{ user_id: users[0]!.id, season: "2026-11" }]);
    const page = (await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: users[1]!.auth })).json() as { pastMayors: { season: string; name: string }[] };
    expect(page.pastMayors).toMatchObject([{ season: "2026-11", name: "jade" }]);
    // A season that is over is recorded, not announced.
    expect(await db.query("select 1 from notifications where kind = 'takeover' and crew_id = $1", [crewId])).toEqual([]);
  });

  it("keeps the name of a past mayor who left the crew (TER-05)", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    await db.query("insert into reigns (id, venue_id, user_id, season, started_at) values ($1, $2, $3, '2026-10', $4)", [randomUUID(), venueId, malik.id, clock]);
    await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: malik.auth });
    const page = (await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: jade.auth })).json() as { pastMayors: { name: string }[] };
    expect(page.pastMayors.map((m) => m.name)).toEqual(["malik"]);
  });

  it("hides venues from other crews", async () => {
    const { venueId } = await setup("jade");
    const stranger = await account("stranger");
    expect((await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: stranger.auth })).statusCode).toBe(404);
  });
});

describe("leaderboard (RANK-01, RANK-06)", () => {
  async function drink(user: User, minutesFromNow = 0, extra: Record<string, unknown> = {}) {
    const id = randomUUID();
    const at = clock + minutesFromNow * MIN;
    await app.inject({
      method: "POST",
      url: "/v1/mutations",
      headers: user.auth,
      payload: { mutations: [{ key: `k-${id}`, mutation: { kind: "drink.add", drink: { id, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: at, loggedAt: at, withFood: false, ...extra } } }] },
    });
    return id;
  }

  it("stops counting past the danger cap of the estimate shown in the app, light meals included (RANK-07, O-85)", async () => {
    const { users, crewId, partyId } = await setup("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    for (const u of [malik, ines]) {
      const body = { weightKg: 70, bodyModel: "female", declaredBody: "female", healthConsentAt: clock };
      await app.inject({ method: "POST", url: "/v1/mutations", headers: u.auth, payload: { mutations: [{ key: randomUUID(), mutation: { kind: "profile.set", profile: body } }] } });
    }
    // Five pints, 40 minutes apart: the last one starts above the cap after a light meal, below it after a full one.
    for (let i = 0; i < 5; i++) {
      for (const [u, food] of [
        [malik, "light"],
        [ines, "full"],
      ] as const) {
        const id = await drink(u, 0, { food });
        expect((await app.inject({ method: "POST", url: `/v1/drinks/${id}/confirm`, headers: jade.auth })).statusCode).toBe(200);
      }
      clock += 40 * MIN;
    }
    const board = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard?period=party&partyId=${partyId}&metric=drinks`, headers: jade.auth })).json() as { rows: { userId: string; value: number }[] };
    const valueOf = (u: User) => board.rows.find((r) => r.userId === u.id)!.value;
    expect([valueOf(malik), valueOf(ines)]).toEqual([4, 5]);
  });

  it("counts only drinks a friend confirmed", async () => {
    const { users, crewId, partyId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const confirmed = await drink(malik);
    await drink(malik, 1);
    const res = await app.inject({ method: "POST", url: `/v1/drinks/${confirmed}/confirm`, headers: jade.auth });
    expect(res.statusCode).toBe(200);
    const board = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard?period=party&partyId=${partyId}&metric=drinks`, headers: malik.auth })).json() as {
      rows: { name: string; value: number; unverified?: number; rank: number }[];
    };
    const row = board.rows.find((r) => r.name === "malik")!;
    expect(row.value).toBe(1);
    expect(row.unverified).toBe(1);
    expect(row.rank).toBe(1);
  });

  it("keeps last week's champion and their streak in the honours list (RANK-04)", async () => {
    const { users, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const confirmed = await drink(malik);
    await app.inject({ method: "POST", url: `/v1/drinks/${confirmed}/confirm`, headers: jade.auth });
    clock += 7 * 24 * 60 * MIN;
    const history = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard/history?metric=drinks`, headers: jade.auth })).json() as {
      weeks: { champions: { name: string; value: number }[] }[];
      months: unknown[];
      streaks: { name: string; current: number; best: number }[];
    };
    expect(history.weeks).toHaveLength(8);
    expect(history.months).toHaveLength(6);
    expect(history.weeks[0]!.champions).toEqual([{ userId: malik.id, name: "malik", value: 1 }]);
    expect(history.streaks).toEqual([{ userId: malik.id, name: "malik", current: 1, best: 1 }]);
  });

  type History = { weeks: { champions: { name: string }[] }[]; streaks: { name: string }[] };
  const history = async (user: User, crewId: string, metric: string) => (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard/history?metric=${metric}`, headers: user.auth })).json() as History;

  it("has no champion and no streak for a week everyone attended (RANK-04)", async () => {
    const { users, crewId } = await setup("jade", "malik");
    for (const u of users) await drink(u);
    clock += 7 * 24 * 60 * MIN;
    // Whoever joined since was not beaten that week.
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: users[0]!.auth })).json() as { code: string };
    for (const name of ["ines", "theo"]) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: (await account(name)).auth });
    const past = await history(users[0]!, crewId, "nights");
    expect(past.weeks.flatMap((w) => w.champions)).toEqual([]);
    expect(past.streaks).toEqual([]);
    const stats = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/stats`, headers: users[0]!.auth })).json() as { totalNights: number; honours: { badges: string[] }[] };
    expect(stats.totalNights).toBe(1);
    expect(stats.honours.flatMap((h) => h.badges)).not.toContain("champion");
  });

  it("names a champion only when they beat somebody", () => {
    const board = (...values: number[]) => values.map((value) => ({ value, rank: 1 + values.filter((v) => v > value).length }));
    const winners = (...values: number[]) => championsOf(board(...values)).length;
    expect(winners(4)).toBe(0);
    expect(winners(0, 0)).toBe(0);
    expect(winners(2, 1)).toBe(1);
    expect(winners(1, 1)).toBe(0);
    expect(winners(3, 3, 1, 1)).toBe(2);
    expect(winners(3, 3, 1)).toBe(0);
  });

  it("does not hand a past title to the runner-up when the champion leaves the crew (RANK-04)", async () => {
    const { users, crewId } = await setup("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    for (const [who, n] of [
      [malik, 2],
      [jade, 1],
    ] as const) {
      for (let i = 0; i < n; i++) await app.inject({ method: "POST", url: `/v1/drinks/${await drink(who, i)}/confirm`, headers: ines.auth });
    }
    clock += 7 * 24 * 60 * MIN;
    expect((await history(jade, crewId, "drinks")).weeks[0]!.champions.map((c) => c.name)).toEqual(["malik"]);
    await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: malik.auth });
    const after = await history(jade, crewId, "drinks");
    expect(after.weeks[0]!.champions).toEqual([]);
    expect(after.streaks).toEqual([]);
  });

  it("never lets someone confirm their own drink", async () => {
    const { users } = await setup("jade");
    const id = await drink(users[0]!);
    expect((await app.inject({ method: "POST", url: `/v1/drinks/${id}/confirm`, headers: users[0]!.auth })).statusCode).toBe(404);
  });

  it("lets a member leave the board and an admin switch it off (RANK-08)", async () => {
    const { users, crewId } = await setup("jade", "malik");
    await app.inject({ method: "PATCH", url: `/v1/crews/${crewId}/me`, headers: users[1]!.auth, payload: { leaderboardOptOut: true } });
    const board = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard`, headers: users[0]!.auth })).json() as { rows: { name: string }[] };
    expect(board.rows.map((r) => r.name)).toEqual(["jade"]);
    await app.inject({ method: "PATCH", url: `/v1/crews/${crewId}/settings`, headers: users[0]!.auth, payload: { leaderboardEnabled: false } });
    expect((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard`, headers: users[0]!.auth })).json()).toMatchObject({ disabled: true });
  });
});

describe("cheers by knocking phones (JOY-01)", () => {
  it("pairs two knocks from the same crew within 1.5 s and lets a verified check-in vouch for an unverified one", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const a = await checkIn(jade, venueId, { mocked: true });
    expect(a.verdict).toBe("unverified");
    await checkIn(malik, venueId);
    const knock = (u: User) => app.inject({ method: "POST", url: "/v1/cheers", headers: u.auth, payload: { crewId } }).then((r) => r.json() as { matched: boolean; withUserId?: string; proof?: boolean });
    expect(await knock(jade)).toEqual({ matched: false });
    clock += 800;
    const second = await knock(malik);
    expect(second.matched).toBe(true);
    expect(second.withUserId).toBe(jade.id);
    expect(second.proof).toBe(true);
    const confirmed = await db.query<{ corroborated: boolean }>("select corroborated from check_ins where id = $1", [a.id]);
    expect(confirmed[0]!.corroborated).toBe(true);
    // Too far apart: no pair.
    expect(await knock(ines)).toEqual({ matched: false });
    clock += 5_000;
    expect(await knock(jade)).toEqual({ matched: false });
    // Someone outside the crew cannot knock into it.
    const stranger = await account("stranger");
    expect((await app.inject({ method: "POST", url: "/v1/cheers", headers: stranger.auth, payload: { crewId } })).statusCode).toBe(404);
  });
});

describe("cheers cannot launder check-ins (AC-04)", () => {
  it("never lets two unverified check-ins lift each other", async () => {
    const { users, venueId, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const a = await checkIn(jade, venueId, { mocked: true });
    const b = await checkIn(malik, venueId, { mocked: true });
    expect([a.verdict, b.verdict]).toEqual(["unverified", "unverified"]);
    await app.inject({ method: "POST", url: "/v1/cheers", headers: jade.auth, payload: { crewId } });
    clock += 500;
    const second = (await app.inject({ method: "POST", url: "/v1/cheers", headers: malik.auth, payload: { crewId } })).json() as { matched: boolean };
    expect(second.matched).toBe(true);
    const rows = await db.query<{ verdict: string }>("select verdict from check_ins where id = any($1::uuid[])", [[a.id, b.id]]);
    expect(rows.map((r) => r.verdict)).toEqual(["unverified", "unverified"]);
  });
});

describe("cheers in one crew at another crew's bar (JOY-01, TER-04)", () => {
  it("leaves the bar's boss in place", async () => {
    const { users, crewId } = await setup("jade", "malik");
    const [jade, malik] = users as [User, User];
    const barCrew = ((await app.inject({ method: "POST", url: "/v1/crews", headers: malik.auth, payload: { name: "Les Pontons" } })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${barCrew}/invites`, headers: malik.auth })).json() as { code: string };
    await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: jade.auth });
    const bar = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${barCrew}/venues`, headers: malik.auth, payload: { id: bar, name: "Le Quai", kind: "bar", ...ZINC } });
    // The HQ counts from the first night (TER-11), so three hours there make Malik its boss.
    await db.query("update venues set is_hq = true where id = $1", [bar]);
    const stay = (u: User, at: number, verdict: string) =>
      db.query(
        `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
         values ($1, $2, $3, $4, $5, $6, 0, '[]', 1, 'h', $4)`,
        [randomUUID(), u.id, bar, at, clock, verdict],
      );
    await stay(malik, clock - 180 * MIN, "accepted");
    await stay(jade, clock - 5 * MIN, "unverified");
    await db.query("insert into reigns (id, venue_id, user_id, season, started_at) values ($1, $2, $3, '2026-11', $4)", [randomUUID(), bar, malik.id, clock - 60 * MIN]);

    await app.inject({ method: "POST", url: "/v1/cheers", headers: jade.auth, payload: { crewId } });
    clock += 500;
    expect((await app.inject({ method: "POST", url: "/v1/cheers", headers: malik.auth, payload: { crewId } })).json()).toMatchObject({ matched: true, proof: true });
    expect(await db.query("select verdict from check_ins where user_id = $1", [jade.id])).toEqual([{ verdict: "accepted" }]);
    expect(await db.query("select user_id, ended_at from reigns where venue_id = $1", [bar])).toEqual([{ user_id: malik.id, ended_at: null }]);
  });
});
