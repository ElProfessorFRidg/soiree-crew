import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Context } from "./context";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { sweepLiveParties } from "./nightWatch";
import { sweepNotifications } from "./notifications/producers";

const MIN = 60_000;
const H = 60 * MIN;
let clock = Date.UTC(2026, 10, 7, 21, 0);
let db: Db;
let app: FastifyInstance;
let live: LiveHub;
let ctx: Context;
let heard: { userId: string; event: Record<string, unknown> }[] = [];

beforeEach(async () => {
  clock = Date.UTC(2026, 10, 7, 21, 0);
  heard = [];
  db = await connectPglite();
  await migrate(db);
  live = new LiveHub();
  ctx = { db, sealer: new Sealer(randomBytes(32).toString("base64")), live, now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" };
  app = await buildApp(ctx);
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  const user = { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
  live.add(user.id, { send: (data: string) => heard.push({ userId: user.id, event: JSON.parse(data) as Record<string, unknown> }) });
  return user;
}
async function crewWithParty(...names: string[]) {
  const users = await Promise.all(names.map(account));
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: users[0]!.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: users[0]!.auth })).json() as { code: string };
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });
  const partyId = await newParty(users, crewId, clock - H);
  return { users, crewId, partyId };
}
async function newParty(users: User[], crewId: string, startsAt: number, kind: "party" | "trip" = "party", endsAt = startsAt + 6 * H) {
  const partyId = randomUUID();
  await app.inject({ method: "POST", url: "/v1/parties", headers: users[0]!.auth, payload: { id: partyId, crewId, name: "Samedi", mood: "party", kind, startsAt, endsAt } });
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: u.auth, payload: { response: "going" } });
  return partyId;
}
let keys = 0;
async function send(u: User, mutation: unknown) {
  keys += 1;
  const res = await app.inject({ method: "POST", url: "/v1/mutations", headers: u.auth, payload: { mutations: [{ key: `key-${keys}-${randomUUID()}`, mutation }] } });
  return (res.json() as { results: { status: string; reason?: string }[] }).results[0]!;
}
const drink = (at: number, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: at, loggedAt: at, withFood: false, ...extra });
const profile = { weightKg: 70, bodyModel: "male", declaredBody: "male", healthConsentAt: Date.UTC(2026, 0, 1) };
type Member = Record<string, unknown> & { userId: string };
const liveOf = async (u: User, partyId: string) => (await app.inject({ method: "GET", url: `/v1/parties/${partyId}/live`, headers: u.auth })).json() as { party: Record<string, unknown>; members: Member[] };
const events = (type: string) => heard.filter((h) => h.event.type === type);
const status = (u: User, partyId: string, payload: Record<string, unknown>) => app.inject({ method: "POST", url: `/v1/parties/${partyId}/status`, headers: u.auth, payload });
const water = (u: User) => send(u, { kind: "water.add", water: { id: randomUUID(), at: clock } });
const post = (u: User, url: string, payload: Record<string, unknown> = {}) => app.inject({ method: "POST", url, headers: u.auth, payload });
const memberOf = async (viewer: User, partyId: string, u: User) => (await liveOf(viewer, partyId)).members.find((m) => m.userId === u.id)!;
const partyRow = async (partyId: string) => (await db.query<{ ends_at: number; closed_at: number | null }>("select ends_at, closed_at from parties where id = $1", [partyId]))[0]!;
const inboxOf = async (u: User, kind: string) =>
  ((await app.inject({ method: "GET", url: "/v1/notifications", headers: u.auth })).json() as { items: { kind: string; partyId: string | null; params: Record<string, unknown> }[] }).items.filter((i) => i.kind === kind);
async function newVenue(u: User, crewId: string) {
  const venueId = randomUUID();
  await post(u, `/v1/crews/${crewId}/venues`, { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 });
  return venueId;
}
const checkIn = async (u: User, venueId: string, extra: Record<string, unknown> = {}) =>
  ((await post(u, "/v1/checkins", { id: randomUUID(), venueId, lat: 48.8501, lng: 2.35007, accuracy: 15, mocked: false, deviceNow: clock, ...extra })).json() as { verdict: string }).verdict;
const round = (u: User, partyId: string, members: User[]) =>
  post(u, `/v1/parties/${partyId}/rounds`, { id: randomUUID(), payerId: u.id, memberIds: members.map((m) => m.id), drink: { presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05 }, amount: 0, currency: "EUR" });
const at = (u: User, partyId: string, lat: number, lng: number) => app.inject({ method: "PUT", url: `/v1/parties/${partyId}/location`, headers: u.auth, payload: { lat, lng, accuracy: 10 } });

describe("editing a logged drink (O-23, O-85)", () => {
  it("changes time, volume and food, drops a friend's confirmation, refuses others and the future", async () => {
    const { users } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const d = drink(clock - 30 * MIN);
    expect((await send(jade, { kind: "drink.add", drink: d })).status).toBe("accepted");
    await db.query("insert into drink_confirmations (drink_id, confirmer_id, at) values ($1, $2, $3)", [d.id, malik.id, clock]);

    // Food alone keeps the confirmation: the friend saw the same glass at the same time.
    expect((await send(jade, { kind: "drink.edit", drink: { ...d, food: "light" } })).status).toBe("accepted");
    expect(await db.query("select 1 from drink_confirmations where drink_id = $1", [d.id])).toHaveLength(1);

    expect((await send(jade, { kind: "drink.edit", drink: { ...d, food: "light", consumedAt: clock - 50 * MIN, volumeMl: 330 } })).status).toBe("accepted");
    expect(await db.query("select 1 from drink_confirmations where drink_id = $1", [d.id])).toHaveLength(0);

    const sync = (await app.inject({ method: "GET", url: "/v1/sync?since=0", headers: jade.auth })).json() as { drinks: Record<string, unknown>[] };
    expect(sync.drinks.find((x) => x.id === d.id)).toMatchObject({ volumeMl: 330, consumedAt: clock - 50 * MIN, food: "light", withFood: true });

    expect((await send(malik, { kind: "drink.edit", drink: { ...d, volumeMl: 1000 } })).reason).toBe("invalid");
    expect((await send(jade, { kind: "drink.edit", drink: { ...d, consumedAt: clock + H } })).reason).toBe("future_drink");
    expect((await send(jade, { kind: "drink.edit", drink: drink(clock - MIN) })).reason).toBe("invalid");
  });

  it("leaves a drink in its finished night, unless its new time is outside that night", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade] = users as [User, User];
    const d = drink(clock - 30 * MIN);
    await send(jade, { kind: "drink.add", drink: d });
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/close`, headers: jade.auth });
    clock += H;
    const partyOf = async () => (await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [d.id]))[0]!.party_id;

    expect((await send(jade, { kind: "drink.edit", drink: { ...d, food: "light" } })).status).toBe("accepted");
    expect(await partyOf()).toBe(partyId);
    expect((await send(jade, { kind: "drink.edit", drink: { ...d, consumedAt: clock - 100 * MIN } })).status).toBe("accepted");
    expect(await partyOf()).toBe(partyId);
    // Half an hour after the end.
    expect((await send(jade, { kind: "drink.edit", drink: { ...d, consumedAt: clock - 30 * MIN } })).status).toBe("accepted");
    expect(await partyOf()).toBeNull();
  });
});

describe("watching over the night", () => {
  it("tells the party once when someone goes quiet, with a threshold set per party (N-29)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    await send(malik, { kind: "water.add", water: { id: randomUUID(), at: clock } });
    expect((await liveOf(jade, partyId)).party.quietAfterMinutes).toBe(45);

    // Only the creator or an admin changes it.
    expect((await app.inject({ method: "PATCH", url: `/v1/parties/${partyId}/settings`, headers: ines.auth, payload: { quietAfterMinutes: 90 } })).statusCode).toBe(403);
    expect((await app.inject({ method: "PATCH", url: `/v1/parties/${partyId}/settings`, headers: jade.auth, payload: { quietAfterMinutes: 90 } })).statusCode).toBe(200);

    clock += 50 * MIN;
    await liveOf(jade, partyId);
    expect(events("party.quiet")).toHaveLength(0);

    clock += 45 * MIN;
    const view = await liveOf(jade, partyId);
    expect(view.members.find((m) => m.userId === malik.id)?.quiet).toBe(true);
    const told = events("party.quiet");
    expect(told.map((h) => h.userId).sort()).toEqual([jade.id, ines.id].sort());
    expect(told[0]!.event).toMatchObject({ userId: malik.id, batteryLow: false });

    await liveOf(ines, partyId);
    expect(events("party.quiet")).toHaveLength(2);
  });

  it("tells the others when an estimate goes past 2.0 g/L, once (O-88)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await send(malik, { kind: "profile.set", profile });
    await send(malik, { kind: "drink.add", drink: drink(clock - 30 * MIN, { presetId: "m-bottle", kind: "spirit", volumeMl: 700, abv: 0.4 }) });
    const danger = events("party.danger");
    expect(danger.map((h) => h.userId)).toEqual([jade.id]);
    expect(danger[0]!.event).toMatchObject({ partyId, userId: malik.id });
    await send(malik, { kind: "drink.add", drink: drink(clock - 20 * MIN) });
    await liveOf(jade, partyId);
    expect(events("party.danger")).toHaveLength(1);
  });

  it("tells the nearest first when someone is unwell, then everyone (N-36)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines", "theo", "lou", "sam");
    const [jade, malik, ines, theo, lou, sam] = users as [User, User, User, User, User, User];
    await at(jade, partyId, 48.85, 2.35);
    await at(malik, partyId, 48.8505, 2.35);
    await at(ines, partyId, 48.9, 2.4);
    await at(theo, partyId, 48.851, 2.351);
    await at(lou, partyId, 45.76, 4.83);
    await status(jade, partyId, { unwell: true });
    const first = events("party.unwell");
    expect(first.map((h) => h.userId).sort()).toEqual([malik.id, theo.id, ines.id].sort());
    expect(first.every((h) => h.event.near === true)).toBe(true);

    clock += 3 * MIN;
    await liveOf(jade, partyId);
    const later = events("party.unwell").slice(3);
    expect(later.map((h) => h.userId).sort()).toEqual([malik.id, ines.id, theo.id, lou.id, sam.id].sort());
    clock += 3 * MIN;
    await liveOf(jade, partyId);
    expect(events("party.unwell")).toHaveLength(8);
  });

  it("tells everyone at once when nobody shares a position (N-36)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    await status(malik, partyId, { unwell: true });
    expect(events("party.unwell").map((h) => h.userId).sort()).toEqual([jade.id, ines.id].sort());
  });

  it("keeps the last position of a dying phone for the party only, until the end (QOL-10)", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const outsider = await account("ines");
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: jade.auth })).json() as { code: string };
    await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: outsider.auth });

    await at(malik, partyId, 48.85, 2.35);
    await status(malik, partyId, { batteryLow: true });
    const seen = (await liveOf(jade, partyId)).members.find((m) => m.userId === malik.id)!;
    expect(seen.batteryLowAt).toBe(clock);
    expect(seen.lastKnown).toMatchObject({ lat: 48.85, lng: 2.35, at: clock });
    expect((await liveOf(outsider, partyId)).members.find((m) => m.userId === malik.id)?.lastKnown).toBeNull();

    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/close`, headers: jade.auth });
    expect((await liveOf(jade, partyId)).members.find((m) => m.userId === malik.id)?.lastKnown).toBeNull();
    expect(await db.query("select 1 from party_members where last_known_sealed is not null")).toHaveLength(0);
  });

  it("takes the last position back with ghost mode (QOL-10)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const lastKnown = async () => (await liveOf(jade, partyId)).members.find((m) => m.userId === malik.id)!.lastKnown;
    await at(malik, partyId, 48.85, 2.35);
    await status(malik, partyId, { batteryLow: true });
    expect(await lastKnown()).toMatchObject({ lat: 48.85, lng: 2.35 });
    expect((await app.inject({ method: "DELETE", url: `/v1/parties/${partyId}/location`, headers: malik.auth })).statusCode).toBe(204);
    expect(await lastKnown()).toBeNull();
    expect(await db.query("select 1 from party_members where last_known_sealed is not null")).toHaveLength(0);
  });

  it("alerts once when several phones look at the same moment (N-29, O-88)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await send(malik, { kind: "profile.set", profile });
    await send(malik, { kind: "drink.add", drink: drink(clock - 30 * MIN, { presetId: "m-bottle", kind: "spirit", volumeMl: 700, abv: 0.4 }) });
    await db.query("update party_members set danger_alerted_at = null");
    heard = [];
    clock += 50 * MIN;
    await Promise.all(Array.from({ length: 5 }, () => liveOf(jade, partyId)));
    expect(events("party.quiet").map((h) => h.userId)).toEqual([jade.id]);
    expect(events("party.danger").map((h) => h.userId)).toEqual([jade.id]);
  });

  it("stops showing levels once the night is closed (N-07)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await send(malik, { kind: "profile.set", profile });
    await send(malik, { kind: "drink.add", drink: drink(clock - 30 * MIN) });
    const seen = async () => (await liveOf(jade, partyId)).members.find((m) => m.userId === malik.id)!;
    expect((await seen()).bac).toBeGreaterThan(0);
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/close`, headers: jade.auth });
    expect(await seen()).toMatchObject({ bac: null, trend: null, drinks: 1 });
  });

  it("keeps a night counted when home safe or a drink comes after its end (RANK-05)", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const nights = async () => {
      const board = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard?period=month&metric=nights`, headers: jade.auth })).json() as { rows: { userId: string; value: number }[] };
      return [malik, ines].map((u) => board.rows.find((r) => r.userId === u.id)!.value);
    };
    for (const u of [malik, ines]) await send(u, { kind: "water.add", water: { id: randomUUID(), at: clock } });
    expect(await nights()).toEqual([1, 1]);

    // The end has passed and nothing has closed the party yet: that happens when someone opens it.
    clock += 7 * H;
    expect((await status(malik, partyId, { homeSafe: true })).statusCode).toBe(200);
    await send(ines, { kind: "drink.add", drink: drink(clock - 6 * H) });
    await liveOf(jade, partyId);
    expect((await status(ines, partyId, { homeSafe: true })).statusCode).toBe(200);
    expect(await nights()).toEqual([1, 1]);
  });

  it("asks who is home once, five minutes after someone closed the night, and only the people who were there (N-25)", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines", "theo");
    const [jade, malik, ines, theo] = users as [User, User, User, User];
    for (const u of [jade, malik, ines]) await water(u);
    await status(ines, partyId, { homeSafe: true });
    await post(jade, `/v1/parties/${partyId}/close`);
    const asked = async () => (await Promise.all([jade, malik, ines, theo].map(async (u) => (await inboxOf(u, "homeCheck")).length))).join();
    await sweepNotifications(ctx);
    expect(await asked()).toBe("0,0,0,0");
    clock += 5 * MIN;
    await sweepNotifications(ctx);
    await sweepNotifications(ctx);
    // Ines is home already, Theo said yes and never came.
    expect(await asked()).toBe("1,1,0,0");
    expect(events("party.homeCheck")).toHaveLength(0);
    // Saying so still works once the night is closed.
    expect((await status(malik, partyId, { homeSafe: true })).statusCode).toBe(200);
    const members = (await liveOf(jade, partyId)).members;
    expect(members.filter((m) => m.homeSafeAt === null).map((m) => m.userId).sort()).toEqual([jade.id, theo.id].sort());
  });

  it("shows arrivals, pace and each member's venue (O-37, HUB-01)", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await send(malik, { kind: "drink.add", drink: drink(clock - 90 * MIN) });
    await send(malik, { kind: "drink.add", drink: drink(clock - 20 * MIN) });
    await send(malik, { kind: "drink.add", drink: drink(clock - 10 * MIN) });
    const venueId = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: jade.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 } });
    await db.query(
      `insert into check_ins (id, user_id, venue_id, party_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
       values ($1, $2, $3, $4, $5, $5, 'accepted', 0, '[]', 1, 'x', $5)`,
      [randomUUID(), malik.id, venueId, partyId, clock - 5 * MIN],
    );
    const m = (await liveOf(jade, partyId)).members.find((x) => x.userId === malik.id)!;
    expect(m.arrivedAt).toBe(clock);
    expect(m.pace).toEqual({ lastHour: 2, previousHour: 1 });
    expect(m.venue).toEqual({ id: venueId, name: "Le Zinc" });
    expect((await liveOf(jade, partyId)).members.find((x) => x.userId === jade.id)?.venue).toBeNull();
  });
});

describe("who is coming", () => {
  it("lists those who said yes and marks the ones already there", async () => {
    const { users: [jade, malik, zoe], crewId, partyId } = (await crewWithParty("jade", "malik", "zoe")) as { users: User[]; crewId: string; partyId: string } & { users: [User, User, User] };
    await post(zoe, `/v1/parties/${partyId}/response`, { response: "declined" });
    await checkIn(malik, await newVenue(jade, crewId));
    const { parties } = (await app.inject({ method: "GET", url: "/v1/parties", headers: zoe.auth })).json() as { parties: { id: string; going: { id: string; name: string; there: boolean }[] }[] };
    const going = parties.find((p) => p.id === partyId)!.going;
    expect(going.map((g) => g.name).sort()).toEqual(["jade", "malik"]);
    expect(going.find((g) => g.id === malik.id)!.there).toBe(true);
  });
});

describe("where I am checked in", () => {
  it("comes back to a phone that restarted, until I leave, go home or hours have passed", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade] = users as [User, User];
    const venueId = await newVenue(jade, crewId);
    const mine = async () => ((await app.inject({ method: "GET", url: "/v1/parties", headers: jade.auth })).json() as { checkIn: { id: string; venueId: string; at: number } | null }).checkIn;
    expect(await mine()).toBeNull();
    await checkIn(jade, venueId);
    const open = (await mine())!;
    expect(open).toMatchObject({ venueId, at: clock });
    clock += 5 * H;
    expect((await post(jade, `/v1/checkins/${open.id}/proof`, { lat: 48.8501, lng: 2.35007, accuracy: 15, mocked: false, deviceNow: clock })).json()).toEqual({ ok: true });
    clock += 5 * H;
    expect((await mine())?.venueId).toBe(venueId);
    clock += 2 * H;
    expect(await mine()).toBeNull();
    await checkIn(jade, venueId);
    await status(jade, partyId, { homeSafe: true });
    expect(await mine()).toBeNull();
  });
});

describe("a sign of life is something the person did (N-29)", () => {
  it("counts a check-in, a message or a photo, and never somebody else's round", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik] = users as [User, User, User];
    const venueId = await newVenue(jade, crewId);
    await water(malik);
    clock += 40 * MIN;
    expect(await checkIn(malik, venueId)).toBe("accepted");
    expect((await memberOf(jade, partyId, malik)).lastSeenAt).toBe(clock);
    const checkedInAt = clock;
    clock += 40 * MIN;
    // Jade logs a round for Malik, who may be passed out next door.
    expect((await round(jade, partyId, [jade, malik])).statusCode).toBe(201);
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ lastSeenAt: checkedInAt, quiet: false });
    expect((await memberOf(jade, partyId, jade)).lastSeenAt).toBe(clock);
    expect(events("party.quiet")).toHaveLength(0);
    clock += 6 * MIN;
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(true);
    // Ines said yes and never came: only Jade hears about it.
    expect(events("party.quiet").map((h) => [h.userId, h.event.userId])).toEqual([[jade.id, malik.id]]);

    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400), Buffer.from([0xff, 0xd9])]).toString("base64");
    ctx.uploadDir = await mkdtemp(join(tmpdir(), "crew-night-"));
    expect((await post(malik, `/v1/parties/${partyId}/photos`, { id: randomUUID(), data: jpeg, width: 100, height: 100 })).statusCode).toBe(201);
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ lastSeenAt: clock, quiet: false });
  });

  it("dates a drink that syncs late at the moment it was logged", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    clock += 2 * H;
    // Logged without network at the start of the night; the phone finds a signal two hours later, in a pocket.
    await send(malik, { kind: "drink.add", drink: drink(clock - 2 * H) });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ lastSeenAt: clock - 2 * H, quiet: true });
  });

  it("is not a phone running out of battery, which is no arrival either", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await status(malik, partyId, { batteryLow: true });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ batteryLow: true, arrivedAt: null, lastActivityAt: null, lastSeenAt: null });
    await water(malik);
    clock += 46 * MIN;
    await status(malik, partyId, { batteryLow: true });
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(true);
  });

  it("tells the people at the party, never those home or who never came, twice a night at most", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines", "theo");
    const [jade, malik, ines, theo] = users as [User, User, User, User];
    for (const u of [jade, malik, ines]) await water(u);
    await status(ines, partyId, { homeSafe: true });
    for (let i = 0; i < 4; i++) {
      clock += 40 * MIN;
      await water(jade);
      clock += 10 * MIN;
      await sweepLiveParties(ctx);
      await water(malik);
    }
    expect(events("party.quiet").map((h) => [h.userId, h.event.userId])).toEqual([
      [jade.id, malik.id],
      [jade.id, malik.id],
    ]);
    expect(await inboxOf(ines, "quietMember")).toEqual([]);
    expect(await inboxOf(theo, "quietMember")).toEqual([]);
  });

  it("waits twice as long for someone checked in at the same bar as a friend who is awake", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const venueId = await newVenue(jade, crewId);
    for (const u of [jade, malik]) expect(await checkIn(u, venueId)).toBe("accepted");
    // Ines is out too, but not at that bar.
    await water(ines);
    clock += 50 * MIN;
    await water(jade);
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(false);
    expect((await memberOf(jade, partyId, ines)).quiet).toBe(true);
    // Company counts only while the friend is awake too.
    clock += 41 * MIN;
    await water(jade);
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(true);
  });

  it("starts the silence over when a friend says they are together, or when the app is opened", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines", "theo");
    const [jade, malik, ines, theo] = users as [User, User, User, User];
    for (const u of [jade, malik, ines]) await water(u);
    clock += 50 * MIN;
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(true);
    expect(await inboxOf(jade, "quietMember")).toHaveLength(2);
    expect((await post(jade, `/v1/parties/${partyId}/members/${malik.id}/with-me`)).statusCode).toBe(200);
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ quiet: false, lastSeenAt: clock });
    // Nobody vouches for themself, nor for someone who is not out.
    expect((await post(malik, `/v1/parties/${partyId}/members/${malik.id}/with-me`)).statusCode).toBe(403);
    await status(ines, partyId, { homeSafe: true });
    expect((await post(jade, `/v1/parties/${partyId}/members/${ines.id}/with-me`)).statusCode).toBe(404);

    clock += 50 * MIN;
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(true);
    await status(malik, partyId, { awake: true });
    expect((await memberOf(jade, partyId, malik)).quiet).toBe(false);
    // Awake at home is not being at the party.
    await status(theo, partyId, { awake: true });
    expect(await memberOf(jade, partyId, theo)).toMatchObject({ arrivedAt: null, quiet: false });
  });

  it("still tells someone when nobody else has used the app", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    await water(malik);
    await status(ines, partyId, { homeSafe: true });
    clock += 50 * MIN;
    await sweepLiveParties(ctx);
    expect(events("party.quiet").map((h) => h.userId)).toEqual([jade.id]);
  });
});

describe("a night goes on while people are out (O-40)", () => {
  it("moves the end while someone not home gives signs of life, then closes", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const end = (await partyRow(partyId)).ends_at;
    clock = end - 10 * MIN;
    await water(malik);
    clock = end + 10 * MIN;
    heard = [];
    expect((await liveOf(jade, partyId)).party).toMatchObject({ live: true, closedAt: null });
    // Every phone hears about the new end.
    expect(events("party.changed").map((h) => h.userId)).toEqual(expect.arrayContaining([jade.id, malik.id]));
    clock = end + 20 * MIN;
    const late = drink(clock);
    await send(malik, { kind: "drink.add", drink: late });
    expect((await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [late.id]))[0]!.party_id).toBe(partyId);
    // Last sign at 3:20: the first half hour with nothing for 45 minutes before it is 4:30.
    clock = end + 5 * H;
    await sweepNotifications(ctx);
    expect(await partyRow(partyId)).toEqual({ ends_at: end + 90 * MIN, closed_at: end + 90 * MIN });
  });

  it("ends as planned when nobody is active, or only people already home", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [, malik] = users as [User, User];
    const end = (await partyRow(partyId)).ends_at;
    clock = end - 90 * MIN;
    await water(malik);
    clock = end - 5 * MIN;
    const second = await newParty(users, crewId, clock - H, "party", end);
    await status(malik, second, { homeSafe: true });
    clock = end + MIN;
    await sweepNotifications(ctx);
    expect(await partyRow(partyId)).toEqual({ ends_at: end, closed_at: end });
    expect(await partyRow(second)).toEqual({ ends_at: end, closed_at: end });
  });

  it("never goes past the longest a party may last", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [, malik] = users as [User, User];
    const start = clock - H;
    for (let i = 0; i < 40; i++) {
      await water(malik);
      await sweepNotifications(ctx);
      clock += 30 * MIN;
    }
    expect((await partyRow(partyId)).closed_at).toBe(start + 18 * H);
  });

  it("takes 'still out' for an answer: an hour more, even once the night was called over", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    for (const u of users) await water(u);
    const end = (await partyRow(partyId)).ends_at;
    clock = end + MIN;
    await sweepNotifications(ctx);
    expect(await inboxOf(malik, "homeCheck")).toHaveLength(1);
    clock = end + 5 * MIN;
    expect((await status(malik, partyId, { stillOut: true })).statusCode).toBe(200);
    expect(await partyRow(partyId)).toEqual({ ends_at: clock + H, closed_at: null });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ lastSeenAt: clock, homeSafeAt: null });
    // The recap is not ready after all, and the question he answered is gone.
    expect(await inboxOf(ines, "recapReady")).toEqual([]);
    expect(await inboxOf(malik, "homeCheck")).toEqual([]);

    // 45 minutes later he is watched over like before.
    clock += 46 * MIN;
    await sweepLiveParties(ctx);
    expect(events("party.quiet").filter((h) => h.event.userId === malik.id).length).toBeGreaterThan(0);

    // The night ends for good: he is asked again, the two others were asked already.
    clock = end + 3 * H;
    await sweepNotifications(ctx);
    expect((await partyRow(partyId)).closed_at).toBe(end + 65 * MIN);
    for (const u of [malik, jade, ines]) expect(await inboxOf(u, "homeCheck")).toHaveLength(1);
    for (const u of [malik, jade, ines]) expect(await inboxOf(u, "notHome")).toHaveLength(1);
  });
});

describe("who was there (O-37)", () => {
  it("marks an arrival at a check-in, and lists it with my parties", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const mine = async (u: User) => ((await app.inject({ method: "GET", url: "/v1/parties", headers: u.auth })).json() as { parties: { id: string; myArrivedAt: number | null }[] }).parties.find((p) => p.id === partyId)!.myArrivedAt;
    const venueId = await newVenue(jade, crewId);
    expect(await mine(malik)).toBeNull();
    // A private check-in stays private: the crew does not learn that he is in.
    await checkIn(malik, venueId, { private: true });
    expect((await memberOf(jade, partyId, malik)).arrivedAt).toBeNull();
    clock += 25 * MIN;
    await checkIn(malik, venueId, { lat: 48.85012 });
    expect(await mine(malik)).toBe(clock);
    expect((await memberOf(jade, partyId, malik)).arrivedAt).toBe(clock);
    expect(await mine(jade)).toBeNull();
  });
});

describe("a glass without alcohol is not a drink (O-37)", () => {
  it("leaves the designated driver's colas out of the count and the pace", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await status(malik, partyId, { designatedDriver: true });
    for (let i = 0; i < 2; i++) await send(malik, { kind: "drink.add", drink: drink(clock - i * MIN, { presetId: "m-soft", kind: "soft", volumeMl: 330, abv: 0 }) });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ drinks: 0, pace: { lastHour: 0, previousHour: 0 } });
    await send(malik, { kind: "drink.add", drink: drink(clock) });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ drinks: 1, pace: { lastHour: 1, previousHour: 0 } });
  });
});

describe("home means out of the bar too (N-25)", () => {
  it("ends the open check-in and leaves the boss of the bar in place", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const venueId = await newVenue(jade, crewId);
    await db.query("update venues set is_hq = true where id = $1", [venueId]);
    await checkIn(malik, venueId);
    clock += 18 * MIN;
    const boss = async () => ((await app.inject({ method: "GET", url: `/v1/venues/${venueId}`, headers: jade.auth })).json() as { bossId: string | null }).bossId;
    expect(await boss()).toBe(malik.id);
    expect((await memberOf(jade, partyId, malik)).venue).toMatchObject({ name: "Le Zinc" });
    await status(malik, partyId, { homeSafe: true });
    expect((await memberOf(jade, partyId, malik)).venue).toBeNull();
    clock += H;
    expect(await boss()).toBe(malik.id);
  });
});

describe("a phone without network until the night was over (SYNC-01)", () => {
  it("puts its drinks in that night without scoring them or waking anyone, and says who was there", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    await water(ines);
    const inesAt = clock;
    clock += 2 * H;
    await water(jade);
    await post(jade, `/v1/parties/${partyId}/close`);
    const board = async (metric: string) =>
      ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/leaderboard?period=month&metric=${metric}`, headers: jade.auth })).json() as { rows: { userId: string; value: number }[] }).rows
        .map((r) => `${r.userId}:${r.value}`)
        .sort();
    const before = await board("drinks");
    expect(await board("nights")).toContain(`${malik.id}:0`);
    heard = [];
    // Still before the planned end, then at noon.
    clock += H;
    const early = drink(inesAt + 10 * MIN, { presetId: "m-bottle", kind: "spirit", volumeMl: 700, abv: 0.4, loggedAt: inesAt });
    await send(ines, { kind: "profile.set", profile });
    await send(ines, { kind: "drink.add", drink: early });
    clock += 11 * H;
    const late = drink(inesAt + 20 * MIN);
    await send(malik, { kind: "drink.add", drink: late });
    for (const d of [early, late]) expect((await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [d.id]))[0]!.party_id).toBe(partyId);
    expect(await board("drinks")).toEqual(before);
    // Malik spent the night in the basement with the others: it is one of theirs together.
    expect(await board("nights")).toContain(`${malik.id}:1`);
    expect(events("party.danger")).toHaveLength(0);
    expect((await memberOf(jade, partyId, malik)).arrivedAt).toBe(inesAt + 20 * MIN);

    // A day later, that night is history.
    clock += 24 * H;
    const old = drink(inesAt + 30 * MIN);
    await send(malik, { kind: "drink.add", drink: old });
    expect((await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [old.id]))[0]!.party_id).toBeNull();
  });
});

describe("a night closed by mistake (O-40)", () => {
  it("opens again within half an hour, for its creator or an admin, as if nothing had happened", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik] = users as [User, User, User];
    for (const u of users) await water(u);
    await post(jade, `/v1/parties/${partyId}/close`);
    expect(await inboxOf(malik, "recapReady")).toHaveLength(1);
    clock += 4 * MIN;
    await sweepNotifications(ctx);
    expect((await post(malik, `/v1/parties/${partyId}/reopen`)).statusCode).toBe(403);
    expect((await post(jade, `/v1/parties/${partyId}/reopen`)).json()).toEqual({ ok: true });
    clock += 5 * MIN;
    await sweepNotifications(ctx);
    expect(await inboxOf(malik, "homeCheck")).toEqual([]);
    expect(await inboxOf(malik, "recapReady")).toEqual([]);
    const d = drink(clock);
    await send(malik, { kind: "drink.add", drink: d });
    expect((await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [d.id]))[0]!.party_id).toBe(partyId);

    // Closed for real: everyone is asked and told as usual. Half an hour later it stays closed.
    await post(jade, `/v1/parties/${partyId}/close`);
    clock += 6 * MIN;
    await sweepNotifications(ctx);
    expect(await inboxOf(malik, "homeCheck")).toHaveLength(1);
    expect(await inboxOf(malik, "recapReady")).toHaveLength(1);
    clock += 25 * MIN;
    expect((await post(jade, `/v1/parties/${partyId}/reopen`)).statusCode).toBe(409);
  });

  it("stays closed once its planned end has passed", async () => {
    const { users, partyId } = await crewWithParty("jade");
    const [jade] = users as [User];
    clock = (await partyRow(partyId)).ends_at + MIN;
    await liveOf(jade, partyId);
    expect((await post(jade, `/v1/parties/${partyId}/reopen`)).statusCode).toBe(409);
  });
});

describe("a trip is several evenings (O-40)", () => {
  it("watches over the evenings only, counts by day and forgets last night's 'home'", async () => {
    const { users, crewId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await db.query("delete from parties");
    // Friday 18:00 in Paris to Sunday 18:00.
    clock = Date.UTC(2026, 10, 6, 17, 0);
    const trip = await newParty(users, crewId, clock, "trip", clock + 48 * H);
    clock = Date.UTC(2026, 10, 7, 0, 0); // 1:00
    await water(jade);
    await send(malik, { kind: "drink.add", drink: drink(clock) });
    await status(malik, trip, { homeSafe: true });
    expect((await memberOf(jade, trip, malik)).homeSafeAt).toBe(clock);
    clock = Date.UTC(2026, 10, 7, 8, 0); // 9:00, everyone asleep in the next room
    await sweepLiveParties(ctx);
    expect(events("party.quiet")).toHaveLength(0);
    expect(await memberOf(jade, trip, malik)).toMatchObject({ homeSafeAt: null, drinks: 0, water: 0, quiet: false });

    clock = Date.UTC(2026, 10, 7, 15, 0); // 16:00, on the beach since the morning
    await water(malik);
    clock = Date.UTC(2026, 10, 7, 20, 10); // 21:10: nothing tonight yet
    await sweepLiveParties(ctx);
    expect(events("party.quiet")).toHaveLength(0);
    await send(malik, { kind: "drink.add", drink: drink(clock) });
    clock += 50 * MIN;
    await sweepLiveParties(ctx);
    expect(events("party.quiet").map((h) => [h.userId, h.event.userId])).toEqual([[jade.id, malik.id]]);
    expect(await memberOf(jade, trip, malik)).toMatchObject({ drinks: 1, water: 1, quiet: true });
  });
});

describe("two parties the same evening", () => {
  it("fills the party that started last, and the party over the trip", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade] = users as [User, User];
    const later = await newParty(users, crewId, clock - 10 * MIN);
    const trip = await newParty(users, crewId, clock - 5 * MIN, "trip", clock + 48 * H);
    const d = drink(clock);
    await send(jade, { kind: "drink.add", drink: d });
    expect((await db.query<{ party_id: string | null }>("select party_id from drinks where id = $1", [d.id]))[0]!.party_id).toBe(later);
    for (const id of [partyId, later, trip]) expect((await memberOf(jade, id, jade)).lastSeenAt).toBe(clock);
  });

  it("says home, unwell and low battery to both", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const second = await newParty(users, crewId, clock - 10 * MIN);
    await water(malik);
    await status(malik, second, { unwell: true, batteryLow: true });
    expect(await memberOf(jade, partyId, malik)).toMatchObject({ unwellAt: clock, batteryLow: true });
    expect(events("party.unwell").map((h) => h.event.partyId).sort()).toEqual([partyId, second].sort());
    await status(malik, partyId, { homeSafe: true });
    expect(await memberOf(jade, second, malik)).toMatchObject({ homeSafeAt: clock, unwellAt: null });
    clock = (await partyRow(second)).ends_at + 2 * H;
    await sweepNotifications(ctx);
    expect(await inboxOf(jade, "notHome")).toEqual([]);
  });

  it("answers for a night that has just ended as well", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    await water(malik);
    await post(jade, `/v1/parties/${partyId}/close`);
    const second = await newParty(users, crewId, clock);
    clock += 30 * MIN;
    await status(malik, second, { homeSafe: true });
    expect((await memberOf(jade, partyId, malik)).homeSafeAt).toBe(clock);
  });
});

describe("SOS called off by the sender (N-28)", () => {
  it("lists my open alerts and clears every banner when I call one off", async () => {
    const { users, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    const { ids } = (await app.inject({ method: "POST", url: "/v1/sos", headers: jade.auth, payload: { partyId } })).json() as { ids: string[] };
    const mine = (await app.inject({ method: "GET", url: "/v1/sos", headers: jade.auth })).json() as { mine: { id: string }[] };
    expect(mine.mine.map((a) => a.id)).toEqual(ids);
    heard = [];
    await app.inject({ method: "POST", url: `/v1/sos/${ids[0]}/resolve`, headers: jade.auth });
    expect(events("crew.changed").map((h) => h.userId)).toContain(malik.id);
    const seen = (await app.inject({ method: "GET", url: "/v1/sos", headers: malik.auth })).json() as { alerts: unknown[] };
    expect(seen.alerts).toHaveLength(0);
  });
});

describe("crews", () => {
  it("lets only an admin delete a crew, its nights with it (ADP-06)", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik");
    const [jade, malik] = users as [User, User];
    expect((await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}`, headers: malik.auth })).statusCode).toBe(403);
    expect((await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}`, headers: jade.auth })).statusCode).toBe(204);
    expect(await db.query("select 1 from parties where id = $1", [partyId])).toHaveLength(0);
    expect(((await app.inject({ method: "GET", url: "/v1/crews", headers: malik.auth })).json() as { crews: unknown[] }).crews).toHaveLength(0);
  });

  it("learns when nights end, where and with whom (QOL-16)", async () => {
    const { users, crewId, partyId } = await crewWithParty("jade", "malik", "ines");
    const [jade, malik] = users as [User, User, User];
    const empty = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/habits`, headers: jade.auth })).json() as { endMinutes: number | null };
    expect(empty.endMinutes).toBeNull();

    const venueId = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: jade.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 } });
    const second = await newParty(users, crewId, clock - 30 * MIN);
    for (const id of [partyId, second]) {
      await send(malik, { kind: "water.add", water: { id: randomUUID(), at: clock } });
      await db.query(
        `insert into check_ins (id, user_id, venue_id, party_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
         values ($1, $2, $3, $4, $5, $5, 'accepted', 0, '[]', 1, 'x', $5)`,
        [randomUUID(), jade.id, venueId, id, clock],
      );
      // Both close at 01:00 Paris time (00:00 UTC in November).
      await db.query("update parties set closed_at = $2 where id = $1", [id, Date.UTC(2026, 10, 8, 0, 0)]);
    }
    const habits = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/habits`, headers: jade.auth })).json() as {
      nights: number;
      endMinutes: number;
      venue: { name: string } | null;
      friends: { userId: string }[];
    };
    expect(habits.nights).toBe(2);
    expect(habits.endMinutes).toBe(25 * 60);
    expect(habits.venue?.name).toBe("Le Zinc");
    expect(habits.friends.map((f) => f.userId)).toEqual([malik.id]);
  });
});
