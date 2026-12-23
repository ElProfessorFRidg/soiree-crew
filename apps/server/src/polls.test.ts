import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

const HOUR = 3_600_000;
// Wednesday 4 November 2026, 12:00 UTC.
const START = Date.UTC(2026, 10, 4, 12, 0);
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

describe("outing polls (N-04)", () => {
  it("collects answers per slot and creates the party with everyone who said yes", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const pollId = randomUUID();
    const friday = { id: randomUUID(), startsAt: clock + 2 * 24 * HOUR + 9 * HOUR, endsAt: clock + 3 * 24 * HOUR + 2 * HOUR };
    const saturday = { id: randomUUID(), startsAt: friday.startsAt + 24 * HOUR, endsAt: friday.endsAt + 24 * HOUR };
    const created = await app.inject({
      method: "POST",
      url: `/v1/crews/${crewId}/polls`,
      headers: jade.auth,
      payload: { id: pollId, title: "Anniv de Théo", place: "Le Zinc", slots: [friday, saturday] },
    });
    expect(created.statusCode).toBe(201);

    await app.inject({ method: "PUT", url: `/v1/polls/${pollId}/votes`, headers: malik.auth, payload: { votes: { [friday.id]: "no", [saturday.id]: "yes" } } });
    await app.inject({ method: "PUT", url: `/v1/polls/${pollId}/votes`, headers: ines.auth, payload: { votes: { [saturday.id]: "maybe" } } });

    const list = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/polls`, headers: ines.auth })).json() as {
      polls: { slots: { id: string; answers: { userId: string; answer: string }[] }[] }[];
    };
    const sat = list.polls[0]!.slots.find((s) => s.id === saturday.id)!;
    expect(sat.answers).toHaveLength(3);

    // Only the author or an admin closes it.
    const partyId = randomUUID();
    expect((await app.inject({ method: "POST", url: `/v1/polls/${pollId}/close`, headers: malik.auth, payload: { slotId: saturday.id, partyId } })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: `/v1/polls/${pollId}/close`, headers: jade.auth, payload: { slotId: saturday.id, partyId } })).statusCode).toBe(200);
    const members = await db.query<{ user_id: string; response: string }>("select user_id, response from party_members where party_id = $1", [partyId]);
    const going = members.filter((m) => m.response === "going").map((m) => m.user_id).sort();
    expect(going).toEqual([jade.id, malik.id].sort());
    expect(members.find((m) => m.user_id === ines.id)?.response).toBe("invited");

    // A closed poll takes no more votes.
    expect((await app.inject({ method: "PUT", url: `/v1/polls/${pollId}/votes`, headers: ines.auth, payload: { votes: { [saturday.id]: "yes" } } })).statusCode).toBe(409);
  });

  it("refuses slots in the past, too long or too far ahead, and polls of other crews", async () => {
    const { users, crewId } = await crew("jade");
    const other = await crew("theo");
    const post = (slot: { startsAt: number; endsAt: number }, user = users[0]!, crew = crewId) =>
      app.inject({ method: "POST", url: `/v1/crews/${crew}/polls`, headers: user.auth, payload: { id: randomUUID(), title: "Soirée", slots: [{ id: randomUUID(), ...slot }] } });
    expect((await post({ startsAt: clock - 48 * HOUR, endsAt: clock - 40 * HOUR })).statusCode).toBe(400);
    expect((await post({ startsAt: clock + HOUR, endsAt: clock + 30 * HOUR })).statusCode).toBe(400);
    expect((await post({ startsAt: clock + 90 * 24 * HOUR, endsAt: clock + 90 * 24 * HOUR + HOUR })).statusCode).toBe(400);
    expect((await post({ startsAt: clock + HOUR, endsAt: clock + 5 * HOUR }, other.users[0]!)).statusCode).toBe(404);
  });
});

describe("a poll whose nights go by (N-04)", () => {
  const friday = () => ({ id: randomUUID(), startsAt: START + 57 * HOUR, endsAt: START + 62 * HOUR });
  async function pollOf(users: User[], crewId: string) {
    const id = randomUUID();
    const first = friday();
    const second = { id: randomUUID(), startsAt: first.startsAt + 24 * HOUR, endsAt: first.endsAt + 24 * HOUR };
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/polls`, headers: users[0]!.auth, payload: { id, title: "Ven ou sam", slots: [first, second] } });
    return { id, first, second };
  }
  type Listed = { id: string; createdByName?: string; partyStartsAt?: number | null; slots: { id: string; answers: { userId: string }[] }[] };
  const list = async (user: User, crewId: string) => ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/polls`, headers: user.auth })).json() as { polls: Listed[] }).polls;
  const vote = (user: User, id: string, votes: Record<string, string>) => app.inject({ method: "PUT", url: `/v1/polls/${id}/votes`, headers: user.auth, payload: { votes } });
  const close = (user: User, id: string, slotId: string) => app.inject({ method: "POST", url: `/v1/polls/${id}/close`, headers: user.auth, payload: { slotId, partyId: randomUUID() } });

  it("takes no answer and makes no party for a night that is over", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const poll = await pollOf(users, crewId);
    clock = poll.first.endsAt + HOUR;
    for (const refused of [await vote(malik, poll.id, { [poll.second.id]: "yes", [poll.first.id]: "yes" }), await close(jade, poll.id, poll.first.id)]) {
      expect([refused.statusCode, (refused.json() as { error: string }).error]).toEqual([409, "poll_over"]);
    }
    expect(await db.query("select 1 from parties")).toEqual([]);
    expect((await list(malik, crewId))[0]!.slots.map((s) => s.answers.map((a) => a.userId))).toEqual([[jade.id], [jade.id]]);
    // The next night still works, and the closed poll says when it is.
    expect((await vote(malik, poll.id, { [poll.second.id]: "yes" })).statusCode).toBe(200);
    expect((await close(jade, poll.id, poll.second.id)).statusCode).toBe(200);
    expect((await list(malik, crewId))[0]!.partyStartsAt).toBe(poll.second.startsAt);
  });

  it("is gone from the list after its last night", async () => {
    const { users, crewId } = await crew("jade");
    const poll = await pollOf(users, crewId);
    clock = poll.second.endsAt - HOUR;
    expect((await list(users[0]!, crewId)).map((p) => p.id)).toEqual([poll.id]);
    clock = poll.second.endsAt + HOUR;
    expect(await list(users[0]!, crewId)).toEqual([]);
  });

  it("drops the answers of someone who left, and still says who proposed it", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const poll = await pollOf([malik], crewId);
    await vote(ines, poll.id, { [poll.first.id]: "yes" });
    await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: malik.auth });
    const [seen] = await list(jade, crewId);
    expect(seen!.createdByName).toBe("malik");
    expect(seen!.slots.map((s) => s.answers.map((a) => a.userId))).toEqual([[ines.id], []]);
  });
});

describe("usual nights (N-05)", () => {
  it("shows who usually goes out on each of the next 14 nights", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    await app.inject({ method: "PUT", url: `/v1/crews/${crewId}/usual-nights`, headers: jade.auth, payload: { weekdays: [4, 5, 5] } });
    await app.inject({ method: "PUT", url: `/v1/crews/${crewId}/usual-nights`, headers: malik.auth, payload: { weekdays: [5] } });
    const res = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/usual-nights`, headers: jade.auth })).json() as {
      members: { userId: string; weekdays: number[] }[];
      nights: { night: string; weekday: number; usually: string[] }[];
    };
    expect(res.members.find((m) => m.userId === jade.id)?.weekdays).toEqual([4, 5]);
    expect(res.nights).toHaveLength(14);
    expect(res.nights[0]!.night).toBe("2026-11-04");
    const friday = res.nights.find((n) => n.night === "2026-11-06")!;
    expect(friday.weekday).toBe(5);
    expect(friday.usually.sort()).toEqual([jade.id, malik.id].sort());
  });
});

describe("crew cards (N-33)", () => {
  it("plays a member's card only once the admin approved it", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    const id = randomUUID();
    const sent = await app.inject({ method: "POST", url: `/v1/crews/${crewId}/cards`, headers: malik.auth, payload: { id, kind: "neverEver", level: "normal", text: "pris le dernier bus de {player} {sneaky}." } });
    expect(sent.json()).toEqual({ status: "pending" });
    const list = async (u: User) => ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/cards`, headers: u.auth })).json() as { cards: { id: string; text: string; status: string }[] }).cards;
    expect(await list(ines)).toEqual([]);
    expect((await list(malik))[0]?.text).toBe("pris le dernier bus de {player} .");
    expect((await app.inject({ method: "POST", url: `/v1/cards/${id}/review`, headers: ines.auth, payload: { approve: true } })).statusCode).toBe(403);
    await app.inject({ method: "POST", url: `/v1/cards/${id}/review`, headers: jade.auth, payload: { approve: true } });
    expect((await list(ines)).map((c) => c.status)).toEqual(["approved"]);
    // The admin's own cards need nobody's approval.
    const own = await app.inject({ method: "POST", url: `/v1/crews/${crewId}/cards`, headers: jade.auth, payload: { id: randomUUID(), kind: "dare", level: "hard", text: "Imite {other} au réveil." } });
    expect(own.json()).toEqual({ status: "approved" });
  });
});

describe("crew wrapped (N-15)", () => {
  type Wrapped = {
    nights: number;
    parties: number;
    venuesVisited: number;
    topVenue: { name: string; visits: number } | null;
    regulars: { name: string; nights: number }[];
    biggestNight: { name: string; people: number } | null;
    busiestWeekday: number | null;
    drinks?: number;
  };
  const story = async (user: User, crewId: string, query: string) => (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/wrapped?${query}`, headers: user.auth })).json() as Wrapped;
  /** A past October night, 21:00 in Paris: everyone in `people` logged a water, and those of `checkedIn` checked in at the bar. */
  async function october(crewId: string, day: number, people: User[], bar?: { id: string; checkedIn: User[] }, name = "Soir") {
    const id = randomUUID();
    const at = Date.UTC(2026, 9, day, 19);
    await db.query("insert into parties (id, crew_id, name, mood, kind, starts_at, ends_at, created_by, created_at) values ($1, $2, $3, 'party', 'party', $4, $5, $6, $4)", [id, crewId, name, at, at + 6 * HOUR, people[0]!.id]);
    for (const u of people) {
      await db.query("insert into party_members (party_id, user_id, response, guest) values ($1, $2, 'going', not exists (select 1 from crew_members where crew_id = $3 and user_id = $2))", [id, u.id, crewId]);
      await db.query("insert into water (id, user_id, party_id, at, updated_at) values ($1, $2, $3, $4, $4)", [randomUUID(), u.id, id, at + HOUR]);
    }
    for (const u of bar?.checkedIn ?? []) {
      await db.query(
        `insert into check_ins (id, user_id, venue_id, party_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, created_at)
         values ($1, $2, $3, $4, $5, $5, 'accepted', 0, '[]', 1, 'h', $5)`,
        [randomUUID(), u.id, bar!.id, id, at],
      );
    }
  }
  async function bar(user: User, crewId: string, name: string) {
    const id = randomUUID();
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: user.auth, payload: { id, name, kind: "bar", lat: 48.85, lng: 2.35 } });
    return id;
  }

  it("makes no claim from one night: the night itself, and nothing usual, favourite or biggest", async () => {
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    await october(crewId, 9, users, { id: await bar(jade, crewId, "Le Zinc"), checkedIn: users }, "Vendredi");
    const wrapped = await story(malik, crewId, "period=month&key=2026-10");
    expect(wrapped).toMatchObject({ nights: 1, parties: 1, venuesVisited: 1, topVenue: null, regulars: [], biggestNight: null, busiestWeekday: null, drinks: 0 });
    expect((await story(malik, crewId, "period=year&key=2026")).nights).toBe(1);
    expect((await story(malik, crewId, "period=month&key=2026-09")).nights).toBe(0);
  });

  it("sums up the month in nights: the favourite bar, who is always there, the biggest night", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik, ines] = users as [User, User, User];
    // A guest from another crew comes along every time: counted, never named as one of the crew.
    const theo = await account("theo");
    const zinc = await bar(jade, crewId, "Le Zinc");
    for (const friday of [2, 9, 16]) await october(crewId, friday, [jade, malik, theo], { id: zinc, checkedIn: [jade] });
    // As many check-ins in one evening at the Quai as in three at the Zinc.
    await october(crewId, 24, [jade, malik, theo, ines], { id: await bar(jade, crewId, "Le Quai"), checkedIn: users }, "Le grand soir");
    const october26 = () => story(ines, crewId, "period=month&key=2026-10");
    const wrapped = await october26();
    expect(wrapped).toMatchObject({ nights: 4, venuesVisited: 2, topVenue: { name: "Le Zinc", visits: 3 }, busiestWeekday: 5, biggestNight: { name: "Le grand soir", people: 4 } });
    expect(wrapped.regulars.map((r) => [r.name, r.nights])).toEqual([
      ["jade", 4],
      ["malik", 4],
    ]);
    // "Always there" is not said of someone who left.
    await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: malik.auth });
    const after = await october26();
    expect(after.nights).toBe(4);
    expect(after.regulars.map((r) => r.name)).toEqual(["jade"]);
  });

  it("names no favourite evening when two weekdays are level", async () => {
    const { users, crewId } = await crew("jade", "malik");
    for (const day of [2, 9, 10, 17]) await october(crewId, day, users);
    expect((await story(users[0]!, crewId, "period=month&key=2026-10")).busiestWeekday).toBeNull();
    await october(crewId, 24, users);
    expect((await story(users[0]!, crewId, "period=month&key=2026-10")).busiestWeekday).toBe(6);
  });
});

describe("crew feed (N-31)", () => {
  it("groups what happened, newest first", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade] = users as [User, User, User];
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/polls`, headers: jade.auth, payload: { id: randomUUID(), title: "Vendredi", slots: [{ id: randomUUID(), startsAt: clock + HOUR, endsAt: clock + 5 * HOUR }] } });
    const feed = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/feed`, headers: jade.auth })).json() as { items: { kind: string; userIds?: string[] }[] };
    // Two arrivals the same day are one line.
    const joined = feed.items.filter((i) => i.kind === "joined");
    expect(joined).toHaveLength(1);
    expect(joined[0]!.userIds).toHaveLength(3);
    expect(feed.items.map((i) => i.kind)).toContain("poll");
  });

  it("keeps the name of someone who left on what they did", async () => {
    const { users, crewId } = await crew("jade", "malik", "ines");
    const [jade, malik] = users as [User, User];
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/polls`, headers: malik.auth, payload: { id: randomUUID(), title: "Anniv", slots: [{ id: randomUUID(), startsAt: clock + HOUR, endsAt: clock + 5 * HOUR }] } });
    await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: malik.auth });
    const feed = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/feed`, headers: jade.auth })).json() as { items: { kind: string; by?: string }[]; names: Record<string, string> };
    expect(feed.items.find((i) => i.kind === "poll")?.by).toBe(malik.id);
    expect(feed.names[malik.id]).toBe("malik");
    expect(Object.keys(feed.names).sort()).toEqual(users.map((u) => u.id).sort());
  });
});

describe("AI card suggestions (AI-03)", () => {
  it("lets only the admin of an opted-in crew ask for suggestions, and saves nothing", async () => {
    await app.close();
    app = await buildApp({
      db,
      sealer: new Sealer(randomBytes(32).toString("base64")),
      live: new LiveHub(),
      now: () => clock,
      publicUrl: "https://crew.test",
      hashSecret: "s",
      ai: { name: "fake", complete: async () => '{"cards":["dormi dans le bus 42 — encore","appelé Théo par le nom du chien"]}' },
    });
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const ask = (u: User) =>
      app.inject({ method: "POST", url: `/v1/crews/${crewId}/cards/suggest`, headers: u.auth, payload: { kind: "neverEver", level: "normal", language: "fr", jokes: "Le bus 42, le chien de Théo, la fois au karaoké" } });
    expect((await ask(jade)).statusCode).toBe(403);
    await app.inject({ method: "PATCH", url: `/v1/crews/${crewId}/settings`, headers: jade.auth, payload: { aiEnabled: true } });
    expect((await ask(malik)).statusCode).toBe(403);
    const res = (await ask(jade)).json() as { cards: string[] };
    expect(res.cards).toEqual(["dormi dans le bus 42 , encore", "appelé Théo par le nom du chien"]);
    expect((await db.query("select * from crew_cards")).length).toBe(0);
  });
});

describe("not feeling well (N-36)", () => {
  it("tells the others at the party, and clears once home safe", async () => {
    await app.close();
    const live = new LiveHub();
    app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live, now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
    const { users, crewId } = await crew("jade", "malik");
    const [jade, malik] = users as [User, User];
    const partyId = randomUUID();
    await app.inject({ method: "POST", url: "/v1/parties", headers: jade.auth, payload: { id: partyId, crewId, name: "Ce soir", mood: "party", kind: "party", startsAt: clock - HOUR, endsAt: clock + 4 * HOUR } });
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: malik.auth, payload: { response: "going" } });
    const heard: string[] = [];
    live.add(jade.id, { send: (data) => heard.push(data) });
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/status`, headers: malik.auth, payload: { unwell: true } });
    expect(heard.some((m) => m.includes("party.unwell"))).toBe(true);
    const view = async () =>
      ((await app.inject({ method: "GET", url: `/v1/parties/${partyId}/live`, headers: jade.auth })).json() as { members: { userId: string; unwellAt: number | null }[] }).members.find((m) => m.userId === malik.id)!;
    expect((await view()).unwellAt).toBe(clock);
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/status`, headers: malik.auth, payload: { homeSafe: true } });
    expect((await view()).unwellAt).toBeNull();
  });
});
