import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

let db: Db;
let app: FastifyInstance;
let sealer: Sealer;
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

const SECTIONS = ["identity", "crews", "titles", "venues", "reviews", "drinks", "records", "nights", "games", "badges"] as const;
const AUDIENCES = ["me", "crews", "friends", "everyone"] as const;

async function setup() {
  const [owner, crewMate, friend, stranger] = (await Promise.all(["owner", "mate", "friend", "stranger"].map(account))) as [User, User, User, User];
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: owner.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: owner.auth })).json() as { code: string };
  await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: crewMate.auth });
  await app.inject({ method: "POST", url: `/v1/users/${friend.id}/friend`, headers: owner.auth });
  await app.inject({ method: "POST", url: `/v1/users/${owner.id}/friend`, headers: friend.auth });
  return { owner, crewMate, friend, stranger, crewId };
}

const view = async (viewer: User, ownerId: string, as?: string) =>
  (await app.inject({ method: "GET", url: `/v1/users/${ownerId}/profile${as ? `?as=${as}` : ""}`, headers: viewer.auth })).json() as {
    sections: Record<string, unknown>;
    friendship: string;
  };

describe("profile audiences (PROF-01, PROF-08)", () => {
  it("returns my identity and private sections for a new account, by UUID or by the me alias", async () => {
    const owner = await account("newprofile");
    for (const id of [owner.id, "me"]) {
      const response = await app.inject({ method: "GET", url: `/v1/users/${id}/profile`, headers: owner.auth });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ userId: owner.id, relation: { me: true }, sections: { identity: { username: "newprofile", displayName: "newprofile" }, drinks: { total: 0 } } });
      expect(response.json().sections.records).toBeDefined();
      expect(response.json().audiences).toBeDefined();
    }
  });
  it("sends each section only to the audiences allowed, for every section and every audience", async () => {
    const { owner, crewMate, friend, stranger } = await setup();
    const expected: Record<(typeof AUDIENCES)[number], { mate: boolean; friend: boolean; stranger: boolean }> = {
      me: { mate: false, friend: false, stranger: false },
      crews: { mate: true, friend: false, stranger: false },
      friends: { mate: false, friend: true, stranger: false },
      everyone: { mate: true, friend: true, stranger: true },
    };
    for (const audience of AUDIENCES) {
      await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { audiences: Object.fromEntries(SECTIONS.map((s) => [s, audience])) } });
      const [m, f, s, me] = await Promise.all([view(crewMate, owner.id), view(friend, owner.id), view(stranger, owner.id), view(owner, owner.id)]);
      for (const section of SECTIONS) {
        expect([section, audience, "mate", section in m.sections]).toEqual([section, audience, "mate", expected[audience].mate]);
        expect([section, audience, "friend", section in f.sections]).toEqual([section, audience, "friend", expected[audience].friend]);
        expect([section, audience, "stranger", section in s.sections]).toEqual([section, audience, "stranger", expected[audience].stranger]);
        expect([section, audience, "me", section in me.sections]).toEqual([section, audience, "me", true]);
      }
    }
  });

  it("previews my profile as a stranger, a friend or a crew mate (PROF-07)", async () => {
    const { owner } = await setup();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { preset: "friends" } });
    expect(Object.keys((await view(owner, owner.id, "stranger")).sections)).toEqual(["identity"]);
    expect(Object.keys((await view(owner, owner.id, "friend")).sections).sort()).toEqual([...SECTIONS].sort());
    expect(Object.keys((await view(owner, owner.id, "crew")).sections)).toEqual(["identity"]);
  });

  it("never gives strangers the dates of venue visits, and hides a hidden venue from everyone else (PROF-03, PROF-05)", async () => {
    const { owner, crewMate, stranger, crewId } = await setup();
    const venueId = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: owner.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 } });
    await db.query(
      `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
       values ($1, $2, $3, $4, $4, 'accepted', 0, '[]', 1, 'h', $4)`,
      [randomUUID(), owner.id, venueId, clock - 3_600_000],
    );
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { preset: "public" } });
    const forStranger = (await view(stranger, owner.id)).sections.venues as { visits: number; lastAt?: number }[];
    expect(forStranger).toEqual([expect.objectContaining({ visits: 1 })]);
    expect(forStranger[0]!.lastAt).toBeUndefined();
    expect(((await view(crewMate, owner.id)).sections.venues as { lastAt?: number }[])[0]!.lastAt).toBeDefined();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { hiddenVenues: [venueId] } });
    expect((await view(crewMate, owner.id)).sections.venues).toEqual([]);
    expect(((await view(owner, owner.id)).sections.venues as unknown[]).length).toBe(1);
  });

  it("shows the venues ruled this season, not a reign left open by an older one (TER-04, TER-06)", async () => {
    const { owner, crewId } = await setup();
    const venueId = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: owner.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 } });
    await db.query(
      `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
       values ($1, $2, $3, $4, $4, 'accepted', 0, '[]', 1, 'h', $4)`,
      [randomUUID(), owner.id, venueId, clock - 3_600_000],
    );
    const shown = async () => {
      const { titles, venues } = (await view(owner, owner.id)).sections as { titles: unknown[]; venues: { ruled: boolean }[] };
      return { titles, ruled: venues.map((v) => v.ruled) };
    };
    await db.query("insert into reigns (id, venue_id, user_id, season, started_at) values ($1, $2, $3, '2026-10', $4)", [randomUUID(), venueId, owner.id, clock - 30 * 86_400_000]);
    expect(await shown()).toEqual({ titles: [], ruled: [false] });
    await db.query("insert into reigns (id, venue_id, user_id, season, started_at) values ($1, $2, $3, '2026-11', $4)", [randomUUID(), venueId, owner.id, clock]);
    expect(await shown()).toEqual({ titles: [{ kind: "mayor", venueName: "Le Zinc" }], ruled: [true] });
  });

  it("makes friends in one tap each, and a block hides everything both ways", async () => {
    const { owner, friend, stranger } = await setup();
    expect((await view(owner, friend.id)).friendship).toBe("friends");
    await app.inject({ method: "POST", url: `/v1/users/${owner.id}/friend`, headers: stranger.auth });
    expect((await view(owner, stranger.id)).friendship).toBe("incoming");
    await app.inject({ method: "POST", url: `/v1/users/${stranger.id}/block`, headers: owner.auth });
    expect((await app.inject({ method: "GET", url: `/v1/users/${owner.id}/profile`, headers: stranger.auth })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/v1/users/${stranger.id}/profile`, headers: owner.auth })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: `/v1/users/${owner.id}/friend`, headers: stranger.auth })).statusCode).toBe(404);
  });
});

describe("moderation (COM-08)", () => {
  it("mutes a member's crew calls for me only, and sends reports to the crew's admins", async () => {
    const { owner, crewMate, crewId } = await setup();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/out-calls`, headers: crewMate.auth, payload: { note: "Qui vient ?" } });
    const calls = async (u: User) => ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: u.auth })).json() as { calls: unknown[] }).calls.length;
    expect(await calls(owner)).toBe(1);
    await app.inject({ method: "POST", url: `/v1/users/${crewMate.id}/mute`, headers: owner.auth });
    expect(await calls(owner)).toBe(0);
    expect(await calls(crewMate)).toBe(1);

    expect((await app.inject({ method: "POST", url: "/v1/reports", headers: crewMate.auth, payload: { targetKind: "profile", targetId: owner.id, reason: "harassment" } })).statusCode).toBe(201);
    const list = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/reports`, headers: owner.auth })).json() as { reports: { reason: string; reporter?: string }[] };
    expect(list.reports).toEqual([expect.objectContaining({ reason: "harassment" })]);
    expect(list.reports[0]!.reporter).toBeUndefined();
    expect((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/reports`, headers: crewMate.auth })).statusCode).toBe(403);
  });
});

describe("search and findability (O-43, PROF-09)", () => {
  const search = async (viewer: User, q: string) =>
    ((await app.inject({ method: "GET", url: `/v1/users/search?q=${encodeURIComponent(q)}`, headers: viewer.auth })).json() as { people: { userId: string; friendship: string }[] }).people.map((p) => p.userId);

  it("shows strangers only by exact username unless they open search, and crew mates always", async () => {
    const { owner, crewMate, stranger } = await setup();
    expect(await search(stranger, "own")).toEqual([]);
    expect(await search(stranger, "owner")).toEqual([owner.id]);
    expect(await search(crewMate, "own")).toEqual([owner.id]);

    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { findable: "nobody" } });
    expect(await search(stranger, "owner")).toEqual([]);
    expect(await search(crewMate, "owner")).toEqual([owner.id]);

    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { findable: "search" } });
    expect(await search(stranger, "wne")).toEqual([owner.id]);
    expect(await search(stranger, "%%")).toEqual([]);
  });

  it("hides blocked people both ways", async () => {
    const { owner, crewMate } = await setup();
    await app.inject({ method: "POST", url: `/v1/users/${owner.id}/block`, headers: crewMate.auth });
    expect(await search(owner, "mate")).toEqual([]);
    expect(await search(crewMate, "owner")).toEqual([]);
  });

  it("accepts a received request instead of sending a second one", async () => {
    const { owner, stranger } = await setup();
    await app.inject({ method: "POST", url: `/v1/users/${owner.id}/friend`, headers: stranger.auth });
    const again = (await app.inject({ method: "POST", url: `/v1/users/${owner.id}/friend`, headers: stranger.auth })).json() as { friendship: string };
    expect(again.friendship).toBe("requested");
    const back = (await app.inject({ method: "POST", url: `/v1/users/${stranger.id}/friend`, headers: owner.auth })).json() as { friendship: string };
    expect(back.friendship).toBe("friends");
    expect((await db.query("select * from friendships")).length).toBe(2);
  });
});

describe("cheat attempt badge (AC-09)", () => {
  it("shows a rejected check-in this week to crew mates only, and drops it once an admin overturns it", async () => {
    const { owner, crewMate, friend, stranger, crewId } = await setup();
    const venueId = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: owner.auth, payload: { id: venueId, name: "La Capsule", kind: "bar", lat: 48.85, lng: 2.35 } });
    const checkIn = randomUUID();
    await db.query(
      `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
       values ($1, $2, $3, $4, $4, 'rejected', 90, '[]', 1, 'h', $4)`,
      [checkIn, crewMate.id, venueId, clock - 2 * 3_600_000],
    );
    const cheat = async (viewer: User) => ((await view(viewer, crewMate.id)) as unknown as { cheat: unknown }).cheat;
    expect(await cheat(owner)).toEqual({ at: clock - 2 * 3_600_000, venue: "La Capsule", count: 1 });
    expect(await cheat(crewMate)).toEqual(expect.objectContaining({ count: 1 }));
    expect(await cheat(friend)).toBeNull();
    expect(await cheat(stranger)).toBeNull();
    const overturned = await app.inject({ method: "POST", url: `/v1/checkins/${checkIn}/overturn`, headers: owner.auth });
    expect(overturned.statusCode).toBe(200);
    expect(await cheat(owner)).toBeNull();
  });
});

describe("solo nights count on the profile (trust outside a crew party)", () => {
  const HOUR = 3_600_000;
  async function drinkAt(user: User, at: number, partyId: string | null = null, meal: Record<string, unknown> = {}): Promise<void> {
    await db.query("insert into drinks (id, user_id, party_id, kind, preset_id, sealed, consumed_at, logged_at, updated_at) values ($1, $2, $3, 'pint', 'm-pint', $5, $4, $4, $4)", [
      randomUUID(),
      user.id,
      partyId,
      at,
      sealer.seal({ volumeMl: 500, abv: 0.05, withFood: false, name: null, ...meal }),
    ]);
  }

  it("takes a light meal for what it is in the highest estimate (O-85, PROF-06)", async () => {
    const { owner, crewMate } = await setup();
    const highest = async (user: User, food: string) => {
      await db.query("insert into body_profiles (user_id, sealed, updated_at) values ($1, $2, $3)", [user.id, sealer.seal({ weightKg: 70, bodyModel: "female" }), clock]);
      for (const at of [clock - 3 * HOUR, clock - 2 * HOUR]) await drinkAt(user, at, null, { withFood: true, food });
      return ((await view(user, user.id)).sections as { records: { highestBac: number } }).records.highestBac;
    };
    expect(await highest(owner, "light")).toBeGreaterThan((await highest(crewMate, "full")) + 0.1);
  });
  type Own = { nights: { total: number; last30Days: number; withCrew: number; solo: number }; records: { biggestNight: number }; drinks: { total: number; usualFirstDrink: number | null } };

  it("makes one solo night of seven drinks logged with no party", async () => {
    const { owner } = await setup();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { preset: "public" } });
    for (let i = 0; i < 7; i++) await drinkAt(owner, clock - 4 * HOUR + i * 20 * 60_000);
    const own = (await view(owner, owner.id)).sections as unknown as Own;
    expect(own.nights).toMatchObject({ total: 1, last30Days: 1, withCrew: 0, solo: 1 });
    expect(own.records.biggestNight).toBe(7);
    expect(own.drinks.total).toBe(7);
    // One evening is not a habit.
    expect(own.drinks.usualFirstDrink).toBeNull();
  });

  it("leaves what holds no alcohol out of the total and the favourites (PROF-02)", async () => {
    const { owner } = await setup();
    const log = async (kind: string, abv: number, id = randomUUID(), mutation = "drink.add") => {
      const drink = { id, presetId: `m-${kind}`, kind, volumeMl: 330, abv, consumedAt: clock - HOUR, loggedAt: clock - HOUR, withFood: false };
      await app.inject({ method: "POST", url: "/v1/mutations", headers: owner.auth, payload: { mutations: [{ key: randomUUID(), mutation: { kind: mutation, drink } }] } });
      return id;
    };
    const pint = await log("pint", 0.05);
    await log("soft", 0);
    // A 0.0 beer picked in the catalogue is a "custom" drink.
    await log("custom", 0);
    const drinks = async () => (await view(owner, owner.id)).sections.drinks as { total: number; favourites: { kind: string; count: number }[] };
    expect(await drinks()).toMatchObject({ total: 1, favourites: [{ kind: "pint", count: 1 }] });
    await log("pint", 0, pint, "drink.edit");
    expect(await drinks()).toMatchObject({ total: 0, favourites: [] });
  });

  it("gives the season's titles, not those of the last 31 days (TER-06)", async () => {
    const { owner, crewId } = await setup();
    const visit = async (at: number) => {
      const venueId = randomUUID();
      await db.query("insert into venues (id, crew_id, name, kind, lat, lng, created_by, created_at) values ($1, $2, 'Bar', 'bar', 48.85, 2.35, $3, $4)", [venueId, crewId, owner.id, at]);
      await db.query(
        `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
         values ($1, $2, $3, $4, $4, 'accepted', 0, '[]', 1, 'h', $4)`,
        [randomUUID(), owner.id, venueId, at],
      );
    };
    const titles = async () => {
      const profile = (await view(owner, owner.id)).sections.titles as { kind: string }[];
      const ranking = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/titles`, headers: owner.auth })).json() as { rows: { userId: string; titles: { kind: string }[] }[] };
      return [profile, ranking.rows.find((r) => r.userId === owner.id)!.titles].map((list) => list.map((t) => t.kind).includes("nomad"));
    };
    // Late October is within 31 days of 7 November, and another season.
    for (let i = 0; i < 12; i++) await visit(Date.UTC(2026, 9, 20 + (i % 8), 20) + i * 60_000);
    expect(await titles()).toEqual([false, false]);
    for (let i = 0; i < 12; i++) await visit(Date.UTC(2026, 10, 2 + (i % 4), 20) + i * 60_000);
    expect(await titles()).toEqual([true, true]);
  });

  it("tells a crew night from a solo one", async () => {
    const { owner, crewId } = await setup();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { preset: "public" } });
    const partyId = randomUUID();
    const day = 24 * HOUR;
    await db.query("insert into parties (id, crew_id, name, mood, kind, starts_at, ends_at, created_by, created_at) values ($1, $2, 'Soir', 'party', 'party', $3, $4, $5, $3)", [
      partyId,
      crewId,
      clock - 2 * day,
      clock - 2 * day + 6 * HOUR,
      owner.id,
    ]);
    await db.query("insert into party_members (party_id, user_id, response) values ($1, $2, 'going')", [partyId, owner.id]);
    await drinkAt(owner, clock - 2 * day + HOUR, partyId);
    await drinkAt(owner, clock - 2 * day + 2 * HOUR, partyId);
    await drinkAt(owner, clock - 5 * day);
    const own = (await view(owner, owner.id)).sections as unknown as Own;
    expect(own.nights).toMatchObject({ total: 2, last30Days: 2, withCrew: 1, solo: 1 });
    expect(own.records.biggestNight).toBe(2);
    const stats = (await app.inject({ method: "GET", url: "/v1/me/stats", headers: owner.auth })).json() as { crewNights: string[] };
    expect(stats.crewNights).toHaveLength(1);
  });

  it("leaves a stranger with only what the audience allows", async () => {
    const { owner, stranger } = await setup();
    for (let i = 0; i < 3; i++) await drinkAt(owner, clock - 4 * HOUR + i * 20 * 60_000);
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { audiences: { nights: "me", records: "me", drinks: "me" } } });
    const hidden = (await view(stranger, owner.id)).sections;
    expect(hidden).not.toHaveProperty("nights");
    expect(hidden).not.toHaveProperty("records");
    expect(hidden).not.toHaveProperty("drinks");
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: owner.auth, payload: { audiences: { nights: "everyone" } } });
    const shown = (await view(stranger, owner.id)).sections as Record<string, unknown>;
    expect(shown.nights).toMatchObject({ total: 1, last30Days: 1, withCrew: 0, solo: 1 });
    expect(shown).not.toHaveProperty("records");
  });
});
