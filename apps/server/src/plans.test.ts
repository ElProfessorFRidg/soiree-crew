import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Context } from "./context";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";
import { sweepPartySoon } from "./plans";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Wednesday 4 November 2026, 12:00 UTC.
const START = Date.UTC(2026, 10, 4, 12, 0);
let clock = START;
let db: Db;
let app: FastifyInstance;
let ctx: Context;

beforeEach(async () => {
  clock = START;
  db = await connectPglite();
  await migrate(db);
  ctx = { db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" } as Context;
  app = await buildApp(ctx);
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
type Notice = { kind: string; params: Record<string, unknown>; readAt: number | null; refId: string | null };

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
const notices = async (user: User) => ((await app.inject({ method: "GET", url: "/v1/notifications", headers: user.auth })).json() as { items: Notice[] }).items;
const about = async (user: User, kind: string) => (await notices(user)).filter((n) => n.kind === kind);
async function party(user: User, crewId: string, startsAt: number, name = "Samedi au Zinc"): Promise<string> {
  const id = randomUUID();
  const res = await app.inject({ method: "POST", url: "/v1/parties", headers: user.auth, payload: { id, crewId, name, mood: "party", kind: "party", startsAt, endsAt: startsAt + 6 * HOUR } });
  expect(res.statusCode).toBe(201);
  return id;
}
const placeOf = async (user: User, id: string) => ((await app.inject({ method: "GET", url: "/v1/parties", headers: user.auth })).json() as { parties: { id: string; place: string }[] }).parties.find((p) => p.id === id)?.place;
async function poll(user: User, crewId: string, title = "Le Nouvel An", place = "") {
  const slots = [2, 3].map((days) => ({ id: randomUUID(), startsAt: START + days * DAY + 9 * HOUR, endsAt: START + days * DAY + 15 * HOUR }));
  const id = randomUUID();
  const res = await app.inject({ method: "POST", url: `/v1/crews/${crewId}/polls`, headers: user.auth, payload: { id, title, place, slots } });
  return { id, first: slots[0]!, second: slots[1]!, status: res.statusCode };
}
const vote = (user: User, id: string, votes: Record<string, string>) => app.inject({ method: "PUT", url: `/v1/polls/${id}/votes`, headers: user.auth, payload: { votes } });
const close = (user: User, id: string, slotId: string) => app.inject({ method: "POST", url: `/v1/polls/${id}/close`, headers: user.auth, payload: { slotId, partyId: randomUUID() } });

describe("a poll reaches the crew (N-04)", () => {
  it("asks everyone but its author, and stops asking once they voted", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const asked = await poll(jade, crewId);
    expect(await about(jade, "pollOpened")).toHaveLength(0);
    expect(await about(malik, "pollOpened")).toMatchObject([{ refId: asked.id, readAt: null, params: { name: "jade", poll: "Le Nouvel An" } }]);
    await vote(malik, asked.id, { [asked.first.id]: "no" });
    expect((await about(malik, "pollOpened"))[0]!.readAt).not.toBeNull();
    expect((await about(ines, "pollOpened"))[0]!.readAt).toBeNull();
  });

  it("takes the question back with the poll", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const asked = await poll(jade, crewId);
    await app.inject({ method: "DELETE", url: `/v1/polls/${asked.id}`, headers: jade.auth });
    expect(await about(malik, "pollOpened")).toHaveLength(0);
  });

  it("tells the chosen date to whoever said yes, asks the undecided, leaves out who said no", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines", "theo");
    const [jade, malik, ines, theo] = users as [User, User, User, User];
    const asked = await poll(jade, crewId);
    await vote(malik, asked.id, { [asked.first.id]: "yes" });
    await vote(ines, asked.id, { [asked.first.id]: "maybe" });
    await vote(theo, asked.id, { [asked.first.id]: "no", [asked.second.id]: "yes" });
    expect((await close(jade, asked.id, asked.first.id)).statusCode).toBe(200);
    expect(await about(malik, "partyPlanned")).toMatchObject([{ readAt: null, params: { going: true, party: "Le Nouvel An", startsAt: asked.first.startsAt } }]);
    expect((await about(ines, "partyPlanned"))[0]!.params.going).toBeUndefined();
    expect(await about(theo, "partyPlanned")).toHaveLength(0);
    const answers = await db.query<{ user_id: string; response: string }>("select user_id, response from party_members");
    expect(Object.fromEntries(answers.map((a) => [a.user_id, a.response]))).toEqual({ [jade.id]: "going", [malik.id]: "going", [ines.id]: "invited", [theo.id]: "declined" });
  });
});

describe("a party set for later (O-36)", () => {
  it("asks the crew who comes, at its new time when it moves, until they answer", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const id = await party(jade, crewId, START + 2 * DAY);
    expect(await about(malik, "partyStarted")).toHaveLength(0);
    expect(await about(malik, "partyPlanned")).toMatchObject([{ readAt: null, params: { name: "jade", party: "Samedi au Zinc", startsAt: START + 2 * DAY } }]);
    await app.inject({ method: "PATCH", url: `/v1/parties/${id}/settings`, headers: jade.auth, payload: { startsAt: START + 3 * DAY, endsAt: START + 3 * DAY + 5 * HOUR } });
    expect((await about(malik, "partyPlanned"))[0]).toMatchObject({ readAt: null, params: { startsAt: START + 3 * DAY } });
    await app.inject({ method: "POST", url: `/v1/parties/${id}/response`, headers: malik.auth, payload: { response: "declined" } });
    expect((await about(malik, "partyPlanned"))[0]!.readAt).not.toBeNull();
  });

  it("says where it is, keeps the place of the poll it comes from, and lets only its author move it", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const asked = await poll(jade, crewId, "Raclette", "Chez Jade");
    const { partyId } = (await close(jade, asked.id, asked.first.id)).json() as { partyId: string };
    expect(await placeOf(malik, partyId)).toBe("Chez Jade");
    const move = (user: User, place: string) => app.inject({ method: "PATCH", url: `/v1/parties/${partyId}/settings`, headers: user.auth, payload: { place } });
    expect((await move(malik, "Ailleurs")).statusCode).toBe(403);
    expect((await move(jade, "  Le Zinc ")).statusCode).toBe(200);
    expect(await placeOf(malik, partyId)).toBe("Le Zinc");
    // An older app says nothing of a place: none is made up.
    expect(await placeOf(malik, await party(jade, crewId, START + 4 * DAY))).toBe("");
  });

  it("gives the new place to those who said yes, and once it is on only to those still on their way", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines", "theo");
    const [jade, malik, ines, theo] = users as [User, User, User, User];
    const id = await party(jade, crewId, START + DAY);
    const answer = (user: User, response: string) => app.inject({ method: "POST", url: `/v1/parties/${id}/response`, headers: user.auth, payload: { response } });
    const set = (payload: object) => app.inject({ method: "PATCH", url: `/v1/parties/${id}/settings`, headers: jade.auth, payload });
    await answer(malik, "going");
    await answer(theo, "going");
    await set({ place: "Le Zinc" });
    expect(await about(malik, "partyMoved")).toMatchObject([{ params: { party: "Samedi au Zinc", place: "Le Zinc", placeOnly: true } }]);
    expect(await about(ines, "partyMoved")).toHaveLength(0);
    expect(await about(jade, "partyMoved")).toHaveLength(0);
    // The same place again, or none, is not news.
    await set({ place: "Le Zinc" });
    await set({ place: "" });
    expect(await about(malik, "partyMoved")).toHaveLength(1);
    const last = async (user: User) => (await about(user, "partyMoved")).map((n) => n.params);
    await set({ startsAt: START + DAY + HOUR, place: "Chez Jade" });
    expect(await last(malik)).toMatchObject([{ place: "Chez Jade", placeOnly: false, startsAt: START + DAY + HOUR }]);
    clock = START + DAY + 2 * HOUR;
    await ctx.db.query("update party_members set arrived_at = $3 where party_id = $1 and user_id = $2", [id, theo.id, clock]);
    await set({ place: "Le Tapis Rouge" });
    expect(await last(malik)).toMatchObject([{ place: "Le Tapis Rouge", placeOnly: true }]);
    expect(await last(theo)).toMatchObject([{ place: "Chez Jade" }]);
  });

  it("stops ringing the crew for someone who plans without end", async () => {
    const { users, crewId } = await crew("jade", "malik");
    for (let i = 1; i <= 9; i++) await party(users[0]!, crewId, START + i * DAY, `Soirée ${i}`);
    expect(await about(users[1]!, "partyPlanned")).toHaveLength(6);
  });

  it("reminds once, two hours before, and only the people it concerns", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const id = await party(jade, crewId, START + DAY);
    await app.inject({ method: "POST", url: `/v1/parties/${id}/response`, headers: ines.auth, payload: { response: "declined" } });
    clock = START + DAY - 3 * HOUR;
    await sweepPartySoon(ctx);
    expect(await about(jade, "partySoon")).toHaveLength(0);
    clock = START + DAY - 2 * HOUR;
    await sweepPartySoon(ctx);
    await sweepPartySoon(ctx);
    // Jade said yes: her own phone reminds her.
    expect(await about(jade, "partySoon")).toHaveLength(0);
    expect(await about(malik, "partySoon")).toMatchObject([{ params: { party: "Samedi au Zinc" } }]);
    expect(await about(ines, "partySoon")).toHaveLength(0);
  });

  it("does not remind of a plan made the same evening", async () => {
    const { users, crewId } = await crew("jade", "malik");
    await party(users[0]!, crewId, START + 4 * HOUR);
    clock = START + 3 * HOUR;
    await sweepPartySoon(ctx);
    expect(await about(users[1]!, "partySoon")).toHaveLength(0);
  });
});
