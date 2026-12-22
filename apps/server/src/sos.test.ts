import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

const H = 3_600_000;
const NOW = Date.UTC(2026, 10, 7, 22, 0);
let db: Db;
let app: FastifyInstance;
beforeEach(async () => {
  db = await connectPglite();
  await migrate(db);
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => NOW, publicUrl: "https://crew.test", hashSecret: "s" });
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
async function crewOf(...names: string[]) {
  const users = await Promise.all(names.map(account));
  const crewId = ((await post(users[0]!, "/v1/crews", { name: "Crew" })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await post(users[0]!, `/v1/crews/${crewId}/invites`)).json() as { code: string };
  for (const u of users.slice(1)) await post(u, `/v1/invites/${code}/accept`);
  return { users, crewId };
}
async function party(host: User, crewId: string) {
  const id = randomUUID();
  await post(host, "/v1/parties", { id, crewId, name: "Samedi", mood: "party", kind: "party", startsAt: NOW - H, endsAt: NOW + 5 * H });
  return id;
}
/** A guest from outside the crew who said yes (COM-05). */
const guest = (partyId: string, user: User) => db.query("insert into party_members (party_id, user_id, response, guest) values ($1, $2, 'going', true)", [partyId, user.id]);
const alertsSeenBy = async (user: User) => ((await app.inject({ method: "GET", url: "/v1/sos", headers: user.auth })).json() as { alerts: { id: string; location: unknown }[] }).alerts;
const told = async () => (await db.query<{ user_id: string }>("select user_id from notifications where kind = 'sos'")).map((n) => n.user_id).sort();
const here = { lat: 48.86, lng: 2.37, accuracy: 10 };

describe("an SOS only says it left when someone gets it", () => {
  it("is refused without a crew, and alone in a crew", async () => {
    const lone = await account("lea");
    const { users } = await crewOf("jade");
    for (const user of [lone, users[0]!]) {
      const answer = await post(user, "/v1/sos", { id: randomUUID(), location: here });
      expect(answer.statusCode).toBe(409);
      expect(answer.json()).toMatchObject({ error: "nobody_to_alert" });
    }
    expect(await db.query("select 1 from sos_alerts")).toHaveLength(0);
  });

  it("names the people it reached, once each even with two crews in common, and again on a retry", async () => {
    const { users } = await crewOf("jade", "tom");
    const [jade, tom] = users as [User, User];
    const second = ((await post(jade, "/v1/crews", { name: "Deux" })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await post(jade, `/v1/crews/${second}/invites`)).json() as { code: string };
    await post(tom, `/v1/invites/${code}/accept`);
    const id = randomUUID();
    const first = await post(jade, "/v1/sos", { id });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ reached: ["tom"] });
    expect((await post(jade, "/v1/sos", { id })).json()).toEqual(first.json());
  });

  it("reaches the party for a guest from outside the crew, not the rest of that crew", async () => {
    const { users, crewId } = await crewOf("jade", "tom", "sam");
    const [jade, tom, sam] = users as [User, User, User];
    const night = await party(jade, crewId);
    await post(tom, `/v1/parties/${night}/response`, { response: "going" });
    const lea = await account("lea");
    await guest(night, lea);

    const answer = await post(lea, "/v1/sos", { id: randomUUID(), partyId: night, location: here });
    expect(answer.statusCode).toBe(201);
    expect(answer.json()).toMatchObject({ reached: ["jade", "tom"] });
    expect(await told()).toEqual([jade.id, tom.id].sort());
    expect((await alertsSeenBy(jade))[0]?.location).toEqual(here);
    expect(await alertsSeenBy(sam)).toHaveLength(0);
  });

  it("reaches the guests of the party too, who can close it", async () => {
    const { users, crewId } = await crewOf("jade");
    const jade = users[0]!;
    const night = await party(jade, crewId);
    const lea = await account("lea");
    await guest(night, lea);
    expect((await post(jade, "/v1/sos", { id: randomUUID(), partyId: night })).json()).toMatchObject({ reached: ["lea"] });
    const [alert] = await alertsSeenBy(lea);
    await post(lea, `/v1/sos/${alert!.id}/resolve`);
    expect(await alertsSeenBy(lea)).toHaveLength(0);
  });

  it("falls back on my crews when nobody at the party can hear it, or when the party is not mine", async () => {
    const mine = await crewOf("jade", "tom");
    const [jade, tom] = mine.users as [User, User];
    const alone = ((await post(jade, "/v1/crews", { name: "Seule" })).json() as { crew: { id: string } }).crew.id;
    const theirs = await crewOf("max", "zoe");
    for (const partyId of [await party(jade, alone), await party(theirs.users[0]!, theirs.crewId), randomUUID()]) {
      const answer = await post(jade, "/v1/sos", { id: randomUUID(), partyId });
      expect(answer.json()).toMatchObject({ reached: ["tom"] });
    }
    expect(await alertsSeenBy(theirs.users[1]!)).toHaveLength(0);
    expect(await alertsSeenBy(tom)).toHaveLength(3);
  });

  it("keeps strangers from closing an alert", async () => {
    const { users } = await crewOf("jade", "tom");
    const max = await account("max");
    const { ids } = (await post(users[0]!, "/v1/sos", { id: randomUUID() })).json() as { ids: string[] };
    await post(max, `/v1/sos/${ids[0]}/resolve`);
    expect(await alertsSeenBy(users[1]!)).toHaveLength(1);
  });
});
