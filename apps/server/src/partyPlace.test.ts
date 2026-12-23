import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { sweepNotifications } from "./notifications/producers";

const H = 3_600_000;
let clock = Date.UTC(2026, 10, 7, 21, 0);
let db: Db;
let app: FastifyInstance;
let heard: { userId: string; type: unknown }[] = [];
let live: LiveHub;

beforeEach(async () => {
  clock = Date.UTC(2026, 10, 7, 21, 0);
  heard = [];
  db = await connectPglite();
  await migrate(db);
  live = new LiveHub();
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live, now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  live.add(body.user.id, { send: (data: string) => heard.push({ userId: body.user.id, type: (JSON.parse(data) as { type: unknown }).type }) });
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}
async function crewOf(...names: string[]) {
  const users = await Promise.all(names.map(account));
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: users[0]!.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: users[0]!.auth })).json() as { code: string };
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });
  return { users, crewId };
}
async function venue(user: User, crewId: string) {
  const id = randomUUID();
  await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: user.auth, payload: { id, name: "Le Zinc", kind: "bar", lat: 48.86, lng: 2.37 } });
  return id;
}
const create = (user: User, crewId: string, place?: unknown, id: string = randomUUID()) =>
  app.inject({ method: "POST", url: "/v1/parties", headers: user.auth, payload: { id, crewId, name: "Samedi", mood: "party", kind: "party", startsAt: clock - H, endsAt: clock + 5 * H, ...(place === undefined ? {} : { place }) } });
const setPlace = (user: User, partyId: string, place: unknown) => app.inject({ method: "PUT", url: `/v1/parties/${partyId}/place`, headers: user.auth, payload: { place } });
const go = (user: User, partyId: string) => app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: user.auth, payload: { response: "going" } });

describe("where a party is", () => {
  it("is optional, so an older app keeps creating parties", async () => {
    const { users, crewId } = await crewOf("jade");
    const answer = await create(users[0]!, crewId);
    expect(answer.statusCode).toBe(201);
    expect(answer.json().party.place).toBeNull();
  });

  it("names the crew's bar, or whose home it is, on every view of the party", async () => {
    const { users, crewId } = await crewOf("jade", "tom");
    const [jade, tom] = users as [User, User];
    const zinc = await venue(jade, crewId);
    const { party } = (await create(jade, crewId, { kind: "venue", venueId: zinc })).json() as { party: { id: string; place: unknown } };
    expect(party.place).toEqual({ kind: "venue", venueId: zinc, hostId: null, name: "Le Zinc" });

    await go(tom, party.id);
    const moved = await setPlace(tom, party.id, { kind: "home", hostId: jade.id });
    const atJades = { kind: "home", venueId: null, hostId: jade.id, name: "jade" };
    expect(moved.json()).toEqual({ place: atJades });
    const listed = (await app.inject({ method: "GET", url: "/v1/parties", headers: jade.auth })).json() as { parties: { place: unknown }[] };
    expect(listed.parties[0]!.place).toEqual(atJades);
    const shown = (await app.inject({ method: "GET", url: `/v1/parties/${party.id}/live`, headers: jade.auth })).json() as { party: { place: unknown } };
    expect(shown.party.place).toEqual(atJades);
  });

  it("keeps no position, even when one is sent along", async () => {
    const { users, crewId } = await crewOf("jade");
    const { party } = (await create(users[0]!, crewId, { kind: "home", hostId: users[0]!.id, lat: 48.8512, lng: 2.3933 })).json() as { party: { id: string } };
    const row = JSON.stringify((await db.query("select * from parties where id = $1", [party.id]))[0]);
    expect(row).not.toContain("48.85");
    expect(row).not.toContain("2.39");
  });

  it("refuses another crew's bar, a stranger as host, and people who are not going", async () => {
    const { users, crewId } = await crewOf("jade", "tom");
    const [jade, tom] = users as [User, User];
    const other = await crewOf("max");
    const theirBar = await venue(other.users[0]!, other.crewId);
    expect((await create(jade, crewId, { kind: "venue", venueId: theirBar })).statusCode).toBe(404);
    const { party } = (await create(jade, crewId)).json() as { party: { id: string } };
    expect((await setPlace(jade, party.id, { kind: "home", hostId: other.users[0]!.id })).statusCode).toBe(404);
    expect((await setPlace(tom, party.id, { kind: "outside" })).statusCode).toBe(403);
    expect((await setPlace(other.users[0]!, party.id, { kind: "outside" })).statusCode).toBe(404);
    expect((await setPlace(jade, party.id, { kind: "outside" })).statusCode).toBe(200);
    expect((await setPlace(jade, party.id, null)).json()).toEqual({ place: null });
  });

  /** Who the sweep asked, once ending the party can no longer be undone. */
  async function askedAfter(partyId: string, host: User): Promise<string[]> {
    expect((await app.inject({ method: "POST", url: `/v1/parties/${partyId}/close`, headers: host.auth })).statusCode).toBe(200);
    clock += 45 * 60_000;
    await sweepNotifications({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live, now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" } as never);
    return (await db.query<{ user_id: string }>("select user_id from notification_marks where key = $1", [`homecheck:${partyId}`])).map((m) => m.user_id).sort();
  }

  it("never asks the host of a home party whether they got home", async () => {
    const { users, crewId } = await crewOf("jade", "tom");
    const [jade, tom] = users as [User, User];
    const { party } = (await create(jade, crewId, { kind: "home", hostId: jade.id })).json() as { party: { id: string } };
    await go(tom, party.id);
    await db.query("update party_members set last_activity_at = $2 where party_id = $1", [party.id, clock]);
    expect(await askedAfter(party.id, jade)).toEqual([tom.id]);
  });

  it("still asks everyone when nobody said whose home it is", async () => {
    const { users, crewId } = await crewOf("jade", "tom");
    const [jade, tom] = users as [User, User];
    const { party } = (await create(jade, crewId, { kind: "home" })).json() as { party: { id: string } };
    await go(tom, party.id);
    await db.query("update party_members set last_activity_at = $2 where party_id = $1", [party.id, clock]);
    expect(await askedAfter(party.id, jade)).toEqual([jade.id, tom.id].sort());
  });
});
