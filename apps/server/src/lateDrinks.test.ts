import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { eventHash } from "./routes/mutations";

const MIN = 60_000;
const H = 60 * MIN;
const EIGHT = Date.UTC(2026, 10, 7, 20, 0);
let clock = EIGHT;
let db: Db;
let app: FastifyInstance;
beforeEach(async () => {
  clock = EIGHT;
  db = await connectPglite();
  await migrate(db);
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
const post = (user: User, url: string, payload: object = {}) => app.inject({ method: "POST", url, headers: user.auth, payload });
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}
async function pair() {
  const [jade, tom] = [await account("jade"), await account("tom")];
  const crewId = ((await post(jade, "/v1/crews", { name: "Crew" })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await post(jade, `/v1/crews/${crewId}/invites`)).json() as { code: string };
  await post(tom, `/v1/invites/${code}/accept`);
  return { jade, tom, crewId };
}
async function party(host: User, crewId: string, startsAt: number) {
  const id = randomUUID();
  await post(host, "/v1/parties", { id, crewId, name: "Samedi", mood: "party", kind: "party", startsAt, endsAt: startsAt + 6 * H });
  return id;
}
const beer = (at: number) => ({ kind: "drink.add" as const, drink: { id: randomUUID(), kind: "beer", presetId: "beer-pint", volumeMl: 500, abv: 0.05, withFood: false, consumedAt: at, loggedAt: clock } });
async function log(user: User, mutation: object, envelope?: object) {
  const answer = await post(user, "/v1/mutations", { mutations: [{ key: envelope ? (envelope as { key: string }).key : randomUUID(), mutation, ...(envelope ? { envelope: (envelope as { body: object }).body } : {}) }] });
  expect(answer.json()).toMatchObject({ results: [{ status: "accepted" }] });
}
const drinksAt = async (partyId: string, user: User) => (await db.query("select 1 from drinks where party_id = $1 and user_id = $2 and deleted_at is null", [partyId, user.id])).length;

describe("what I logged before joining", () => {
  it("comes with me when I answer late, water too, and nothing from before the party", async () => {
    const { jade, tom, crewId } = await pair();
    await log(tom, beer(clock - H));
    const night = await party(jade, crewId, clock);
    clock += 2 * H;
    await log(tom, beer(clock - H));
    await log(tom, beer(clock - 30 * MIN));
    await log(tom, { kind: "water.add", water: { id: randomUUID(), at: clock - 20 * MIN } });
    expect(await drinksAt(night, tom)).toBe(0);

    await post(tom, `/v1/parties/${night}/response`, { response: "going" });
    expect(await drinksAt(night, tom)).toBe(2);
    expect(await db.query("select 1 from water where party_id = $1", [night])).toHaveLength(1);
    const live = (await app.inject({ method: "GET", url: `/v1/parties/${night}/live`, headers: jade.auth })).json() as { members: { userId: string; drinks: number }[] };
    expect(live.members.find((m) => m.userId === tom.id)?.drinks).toBe(2);
  });

  it("stays mine when I decline", async () => {
    const { jade, tom, crewId } = await pair();
    const night = await party(jade, crewId, clock);
    clock += H;
    await log(tom, beer(clock - 10 * MIN));
    await post(tom, `/v1/parties/${night}/response`, { response: "declined" });
    expect(await drinksAt(night, tom)).toBe(0);
  });

  it("comes with me when I create the party after the first drinks", async () => {
    const { jade, crewId } = await pair();
    await log(jade, beer(clock - 20 * MIN));
    expect(await drinksAt(await party(jade, crewId, clock - 30 * MIN), jade)).toBe(1);
  });

  it("leaves the drinks of another party where they are", async () => {
    const { jade, tom, crewId } = await pair();
    const first = await party(tom, crewId, clock);
    clock += H;
    await log(tom, beer(clock));
    const second = await party(jade, crewId, clock - 30 * MIN);
    await post(tom, `/v1/parties/${second}/response`, { response: "going" });
    expect([await drinksAt(first, tom), await drinksAt(second, tom)]).toEqual([1, 0]);
  });
});

describe("a night spent offline", () => {
  async function offline(user: User, ageMs: number) {
    const { nonces } = (await post(user, "/v1/nonces")).json() as { nonces: { nonce: string }[] };
    return (mutation: object) => {
      const key = randomUUID();
      return { key, body: { installId: randomUUID(), bootId: "boot-1", seq: 1, prevHash: "", nonce: nonces[0]!.nonce, ageMs, hash: eventHash("", key, mutation) } };
    };
  }

  it("still counts when the phone proves the drink was logged before the end", async () => {
    const { jade, crewId } = await pair();
    const night = await party(jade, crewId, clock);
    const seal = await offline(jade, 2 * H);
    clock += H;
    const drink = beer(clock);
    clock += H;
    await post(jade, `/v1/parties/${night}/close`);
    clock += H;
    await log(jade, drink, seal(drink));
    expect(await drinksAt(night, jade)).toBe(1);
    const me = (await db.query<{ arrived_at: number; last_activity_at: number }>("select arrived_at, last_activity_at from party_members where party_id = $1 and user_id = $2", [night, jade.id]))[0]!;
    expect([me.arrived_at, me.last_activity_at]).toEqual([clock - 2 * H, clock - 2 * H]);
  });

  it("adds nothing to a finished night without that proof, or when it was logged after", async () => {
    const { jade, crewId } = await pair();
    const night = await party(jade, crewId, clock);
    clock += 2 * H;
    await post(jade, `/v1/parties/${night}/close`);
    clock += H;
    await log(jade, beer(clock - 2 * H));
    const late = beer(clock - 2 * H);
    await log(jade, late, (await offline(jade, 10 * MIN))(late));
    expect(await drinksAt(night, jade)).toBe(0);
  });

  it("does not take a proof given out once the night was over", async () => {
    const { jade, crewId } = await pair();
    const night = await party(jade, crewId, clock);
    clock += H;
    const at = clock;
    await post(jade, `/v1/parties/${night}/close`);
    clock += 12 * H;
    const seal = await offline(jade, 12 * H + 10 * MIN);
    const drink = beer(at - 10 * MIN);
    await log(jade, drink, seal(drink));
    expect(await drinksAt(night, jade)).toBe(0);
  });
});
