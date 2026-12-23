import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

const HOUR = 3_600_000;
const START = Date.UTC(2026, 10, 6, 21, 0);
let clock = START;
let db: Db;
let app: FastifyInstance;

beforeEach(async () => {
  clock = START;
  db = await connectPglite();
  await migrate(db);
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; name: string; auth: { authorization: string } };
type Method = "GET" | "POST" | "DELETE";
const call = (user: User, method: Method, url: string, payload?: object) => app.inject({ method, url, headers: user.auth, ...(payload ? { payload } : {}) });

async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  return { id: body.user.id, name: username, auth: { authorization: `Bearer ${body.token}` } };
}

/** A crew at a party that started an hour ago, everyone in and there. */
async function night(names: string[]): Promise<{ users: User[]; partyId: string }> {
  const users: User[] = [];
  for (const name of names) users.push(await account(name));
  const crew = (await call(users[0]!, "POST", "/v1/crews", { name: "Crew" })).json() as { crew: { id: string } };
  for (const user of users.slice(1)) {
    const invite = (await call(users[0]!, "POST", `/v1/crews/${crew.crew.id}/invites`, {})).json() as { code: string };
    expect((await call(user, "POST", `/v1/invites/${invite.code}/accept`)).statusCode).toBeLessThan(300);
  }
  const partyId = randomUUID();
  const made = await call(users[0]!, "POST", "/v1/parties", { id: partyId, crewId: crew.crew.id, name: "Friday", mood: "party", kind: "party", startsAt: clock, endsAt: clock + 8 * HOUR });
  expect(made.statusCode).toBeLessThan(300);
  for (const user of users.slice(1)) await call(user, "POST", `/v1/parties/${partyId}/response`, { response: "going" });
  await db.query("update party_members set arrived_at = $1", [clock]);
  clock += HOUR;
  return { users, partyId };
}

interface Round {
  id: string;
  status: "lobby" | "on" | "over";
  winnerId: string | null;
  players: { userId: string; hits: number; outAt: number | null; outBy: string | null }[];
  me: { target: { userId: string; name: string } | null; mission: number | null; swapped: boolean; claimedAt: number | null; caughtBy: { userId: string; mission: number } | null } | null;
}
const roundOf = async (user: User, partyId: string) => ((await call(user, "GET", `/v1/parties/${partyId}/missions`)).json() as { round: Round | null }).round;
const act = (user: User, id: string, body: object) => call(user, "POST", `/v1/missions/${id}`, body);

async function hunt(names: string[]) {
  const { users, partyId } = await night(names);
  const id = ((await call(users[0]!, "POST", `/v1/parties/${partyId}/missions`, { id: randomUUID() })).json() as { id: string }).id;
  for (const user of users.slice(1)) expect((await act(user, id, { action: "join" })).statusCode).toBe(200);
  expect((await act(users[0]!, id, { action: "start" })).statusCode).toBe(200);
  const byId = (userId: string) => users.find((u) => u.id === userId)!;
  return { users, partyId, id, byId };
}

describe("N-41 missions", () => {
  it("needs three people, and two people opening at once share one round", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const first = (await call(users[0]!, "POST", `/v1/parties/${partyId}/missions`, { id: randomUUID() })).json() as { id: string };
    const second = (await call(users[1]!, "POST", `/v1/parties/${partyId}/missions`, { id: randomUUID() })).json() as { id: string };
    expect(second.id).toBe(first.id);
    expect((await act(users[0]!, first.id, { action: "start" })).json()).toEqual({ error: "too_few" });
    await act(users[2]!, first.id, { action: "join" });
    expect((await act(users[2]!, first.id, { action: "start" })).statusCode).toBe(200);
    expect((await call(users[0]!, "POST", `/v1/parties/${partyId}/missions`, { id: randomUUID() })).json()).toEqual({ error: "mission_started" });
  });

  it("shows each phone its own target and never who hunts whom", async () => {
    const { users, partyId } = await hunt(["ann", "bob", "cat", "dan"]);
    for (const user of users) {
      const response = await call(user, "GET", `/v1/parties/${partyId}/missions`);
      const { round } = response.json() as { round: Round };
      expect(round.me!.target!.userId).not.toBe(user.id);
      expect(round.me!.caughtBy).toBeNull();
      expect(round.players.every((p) => !("targetId" in p) && !("mission" in p))).toBe(true);
    }
    const summary = (await call(users[0]!, "GET", `/v1/parties/${partyId}/live`)).json() as { night: { missions: object } };
    expect(summary.night.missions).toEqual({ status: "on", players: 4, alive: 4, mine: true, claimed: false });
  });

  it("scores only when the target says so, then hands over their target, down to one winner", async () => {
    const { users, partyId, id, byId } = await hunt(["ann", "bob", "cat", "dan"]);
    const hunter = users[0]!;
    // Nobody can score alone: an answer without a claim, or from the wrong person, does nothing.
    expect((await act(hunter, id, { action: "answer", caught: true })).json()).toEqual({ error: "no_claim" });
    let mine = (await roundOf(hunter, partyId))!.me!;
    const target = byId(mine.target!.userId);
    const theirs = (await roundOf(target, partyId))!.me!;
    await act(hunter, id, { action: "claim" });
    expect((await roundOf(target, partyId))!.me!.caughtBy).toMatchObject({ userId: hunter.id, mission: mine.mission });
    const inbox = (await call(target, "GET", "/v1/notifications")).json() as { items: { kind: string }[] };
    expect(inbox.items.some((n) => n.kind === "missionClaim")).toBe(true);
    // "No": the hunt goes on, with the same target.
    await act(target, id, { action: "answer", caught: false });
    expect((await roundOf(hunter, partyId))!.me).toMatchObject({ target: { userId: target.id }, claimedAt: null });
    await act(hunter, id, { action: "claim" });
    await act(target, id, { action: "answer", caught: true });
    mine = (await roundOf(hunter, partyId))!.me!;
    expect(mine).toMatchObject({ target: { userId: theirs.target!.userId }, mission: theirs.mission });
    for (let left = 2; left > 0; left--) {
      await act(hunter, id, { action: "claim" });
      await act(byId(mine.target!.userId), id, { action: "answer", caught: true });
      mine = (await roundOf(hunter, partyId))!.me!;
    }
    const end = (await roundOf(target, partyId))!;
    expect(end).toMatchObject({ status: "over", winnerId: hunter.id });
    expect(end.players.find((p) => p.userId === hunter.id)!.hits).toBe(3);
    expect(end.players.find((p) => p.userId === target.id)!.outBy).toBe(hunter.id);
  });

  it("changes a mission once per target", async () => {
    const { users, partyId, id } = await hunt(["ann", "bob", "cat"]);
    const before = (await roundOf(users[1]!, partyId))!.me!.mission;
    expect((await act(users[1]!, id, { action: "swap" })).statusCode).toBe(200);
    expect((await roundOf(users[1]!, partyId))!.me!.mission).not.toBe(before);
    expect((await act(users[1]!, id, { action: "swap" })).json()).toEqual({ error: "already_swapped" });
  });

  it("nobody hunts someone who went home, and the hunter gets the next one without a hit", async () => {
    const { users, partyId, byId } = await hunt(["ann", "bob", "cat", "dan"]);
    const hunter = users[0]!;
    const target = byId((await roundOf(hunter, partyId))!.me!.target!.userId);
    const next = (await roundOf(target, partyId))!.me!.target!.userId;
    expect((await call(target, "POST", `/v1/parties/${partyId}/status`, { homeSafe: true })).statusCode).toBeLessThan(300);
    const round = (await roundOf(hunter, partyId))!;
    expect(round.me!.target!.userId).toBe(next);
    expect(round.players.reduce((sum, p) => sum + p.hits, 0)).toBe(0);
  });

  it("ends with the party, for whoever is ahead", async () => {
    const { users, partyId, id, byId } = await hunt(["ann", "bob", "cat", "dan"]);
    const hunter = users[1]!;
    const target = byId((await roundOf(hunter, partyId))!.me!.target!.userId);
    await act(hunter, id, { action: "claim" });
    await act(target, id, { action: "answer", caught: true });
    expect((await call(users[0]!, "POST", `/v1/parties/${partyId}/close`)).statusCode).toBeLessThan(300);
    expect(await roundOf(hunter, partyId)).toMatchObject({ status: "over", winnerId: hunter.id });
    expect((await act(hunter, id, { action: "claim" })).json()).toEqual({ error: "mission_over" });
  });

  it("is closed to people outside the party and to those who said no", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const stranger = await account("zed");
    expect((await call(stranger, "GET", `/v1/parties/${partyId}/missions`)).statusCode).toBe(404);
    await call(users[2]!, "POST", `/v1/parties/${partyId}/response`, { response: "declined" });
    expect((await call(users[2]!, "POST", `/v1/parties/${partyId}/missions`, { id: randomUUID() })).json()).toEqual({ error: "not_going" });
  });

  it("goes with an account that is erased, and the ring stays whole", async () => {
    const { users, partyId } = await hunt(["ann", "bob", "cat", "dan"]);
    expect((await call(users[3]!, "DELETE", "/v1/me")).statusCode).toBe(204);
    const targets = new Set<string>();
    for (const user of users.slice(0, 3)) targets.add((await roundOf(user, partyId))!.me!.target!.userId);
    expect([...targets].sort()).toEqual(users.slice(0, 3).map((u) => u.id).sort());
  });
});

interface Bet {
  id: string;
  outcome: boolean | null;
  picks: { userId: string; side: boolean }[];
  calls: { yes: number; no: number };
}
const betsOf = async (user: User, partyId: string) => ((await call(user, "GET", `/v1/parties/${partyId}/bets`)).json() as { bets: Bet[] }).bets;

describe("N-42 bets", () => {
  async function bet(user: User, partyId: string, closesInMinutes: 15 | null = null): Promise<string> {
    const id = randomUUID();
    expect((await call(user, "POST", `/v1/parties/${partyId}/bets`, { id, question: "Cat leaves before 1?", stake: 2, closesInMinutes })).statusCode).toBe(201);
    return id;
  }
  const say = (user: User, id: string, body: object) => call(user, "POST", `/v1/bets/${id}`, body);

  it("keeps the first pick, and closes on time", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const id = await bet(users[0]!, partyId, 15);
    await say(users[1]!, id, { action: "pick", side: true });
    expect((await say(users[1]!, id, { action: "pick", side: false })).json()).toEqual({ error: "bet_taken" });
    clock += 16 * 60_000;
    expect((await say(users[2]!, id, { action: "pick", side: false })).json()).toEqual({ error: "bet_closed" });
    expect((await betsOf(users[0]!, partyId))[0]!.picks).toHaveLength(1);
  });

  it("is settled at once by someone who lost, and by two voices otherwise", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const [ann, bob, cat] = users as [User, User, User];
    const first = await bet(ann, partyId);
    await say(ann, first, { action: "pick", side: true });
    await say(bob, first, { action: "pick", side: false });
    // The winner alone cannot decide.
    await say(ann, first, { action: "call", outcome: true });
    expect((await betsOf(ann, partyId))[0]).toMatchObject({ outcome: null, calls: { yes: 1, no: 0 } });
    await say(cat, first, { action: "call", outcome: true });
    expect((await betsOf(ann, partyId))[0]!.outcome).toBe(true);
    const second = await bet(ann, partyId);
    await say(ann, second, { action: "pick", side: true });
    await say(bob, second, { action: "pick", side: false });
    await say(bob, second, { action: "call", outcome: true });
    expect((await betsOf(ann, partyId)).find((b) => b.id === second)!.outcome).toBe(true);
    expect((await say(ann, second, { action: "call", outcome: false })).json()).toEqual({ error: "bet_settled" });
  });

  it("cannot vanish once someone else is in", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const id = await bet(users[0]!, partyId);
    expect((await say(users[1]!, id, { action: "cancel" })).statusCode).toBe(403);
    await say(users[1]!, id, { action: "pick", side: true });
    expect((await say(users[0]!, id, { action: "cancel" })).json()).toEqual({ error: "bet_taken" });
    const live = (await call(users[2]!, "GET", `/v1/parties/${partyId}/live`)).json() as { night: { bets: object } };
    expect(live.night.bets).toEqual({ open: 1, waiting: 1 });
  });

  it("can still be settled once the party is over, not taken", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const [ann, bob, cat] = users as [User, User, User];
    const id = await bet(ann, partyId);
    await say(ann, id, { action: "pick", side: true });
    await say(bob, id, { action: "pick", side: false });
    expect((await call(ann, "POST", `/v1/parties/${partyId}/close`)).statusCode).toBeLessThan(300);
    expect((await say(cat, id, { action: "pick", side: true })).json()).toEqual({ error: "bet_closed" });
    const summary = async () => ((await call(cat, "GET", `/v1/parties/${partyId}/live`)).json() as { night: { bets: object } }).night.bets;
    expect(await summary()).toEqual({ open: 1, waiting: 0 });
    await say(bob, id, { action: "call", outcome: true });
    expect((await betsOf(ann, partyId))[0]!.outcome).toBe(true);
    expect(await summary()).toEqual({ open: 0, waiting: 0 });
  });
});

describe("N-43 plan of the night", () => {
  it("keeps stops in order, tells everyone when it is time to move, once", async () => {
    const { users, partyId } = await night(["ann", "bob", "cat"]);
    const [bar, club] = [randomUUID(), randomUUID()];
    expect((await call(users[1]!, "POST", `/v1/parties/${partyId}/stops`, { id: club, name: "Club", at: clock + 4 * HOUR })).statusCode).toBe(201);
    expect((await call(users[0]!, "POST", `/v1/parties/${partyId}/stops`, { id: bar, name: "Bar", at: clock + HOUR })).statusCode).toBe(201);
    expect((await call(users[0]!, "POST", `/v1/parties/${partyId}/stops`, { id: randomUUID(), name: "Too late", at: clock + 48 * HOUR })).statusCode).toBe(400);
    const stops = async () => ((await call(users[2]!, "GET", `/v1/parties/${partyId}/live`)).json() as { night: { stops: { id: string; movedAt: number | null }[] } }).night.stops;
    expect((await stops()).map((s) => s.id)).toEqual([bar, club]);
    await call(users[0]!, "POST", `/v1/stops/${bar}`, { action: "move" });
    await call(users[1]!, "POST", `/v1/stops/${bar}`, { action: "move" });
    expect((await stops())[0]!.movedAt).toBe(clock);
    const inbox = (await call(users[2]!, "GET", "/v1/notifications")).json() as { items: { kind: string; count: number; params: { venue: string } }[] };
    expect(inbox.items.filter((n) => n.kind === "moveOn")).toMatchObject([{ count: 1, params: { venue: "Bar" } }]);
    await call(users[2]!, "POST", `/v1/stops/${club}`, { action: "remove" });
    expect(await stops()).toHaveLength(1);
  });
});
