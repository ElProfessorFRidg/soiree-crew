import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

let db: Db;
let app: FastifyInstance;
const START = Date.UTC(2026, 10, 7, 19, 0);
let clock = START;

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
async function crewOf(...users: User[]) {
  const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: users[0]!.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
  const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: users[0]!.auth })).json() as { code: string };
  for (const u of users.slice(1)) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });
  return crewId;
}

describe("radar (N-01 to N-03)", () => {
  it("shows a status to the crew and to nobody else", async () => {
    const [jade, malik, stranger] = [await account("jade"), await account("malik"), await account("stranger")];
    const crewId = await crewOf(jade, malik);
    await crewOf(stranger);
    const radar0 = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: jade.auth })).json() as { tonight: string };
    await app.inject({ method: "PUT", url: "/v1/status", headers: jade.auth, payload: { night: radar0.tonight, status: "going_out", fromMinute: 1320, place: "Le Zinc" } });
    const radar = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: malik.auth })).json() as { statuses: { userId: string; status: string; place: string }[]; nights: string[] };
    expect(radar.nights).toHaveLength(7);
    expect(radar.statuses).toEqual([expect.objectContaining({ userId: jade.id, status: "going_out", place: "Le Zinc" })]);
    expect((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: stranger.auth })).statusCode).toBe(404);
  });

  it("counts a yes to a party as a plan for its night, unless something else was said by hand", async () => {
    const [jade, malik, ines] = [await account("jade"), await account("malik"), await account("ines")];
    const crewId = await crewOf(jade, malik, ines);
    const partyId = randomUUID();
    await app.inject({ method: "POST", url: "/v1/parties", headers: jade.auth, payload: { id: partyId, crewId, name: "Au Zinc", mood: "party", kind: "party", startsAt: START + 2 * 3_600_000, endsAt: START + 8 * 3_600_000 } });
    for (const u of [malik, ines]) await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: u.auth, payload: { response: "going" } });
    await app.inject({ method: "PUT", url: "/v1/status", headers: ines.auth, payload: { night: "2026-11-07", status: "home" } });
    const seen = async () => ((await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: jade.auth })).json() as { statuses: { userId: string; status: string }[] }).statuses;
    // 22:00 in Paris.
    const yes = { night: "2026-11-07", status: "going_out", fromMinute: 22 * 60, toMinute: null, place: "Au Zinc", partyId };
    expect((await seen()).find((x) => x.userId === malik.id)).toEqual({ userId: malik.id, ...yes });
    expect((await seen()).find((x) => x.userId === jade.id)).toMatchObject(yes);
    expect((await seen()).find((x) => x.userId === ines.id)?.status).toBe("home");
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: malik.auth, payload: { response: "declined" } });
    expect((await seen()).some((x) => x.userId === malik.id)).toBe(false);
  });

  it("turns replies to 'who's in?' into statuses", async () => {
    const [jade, malik] = [await account("jade"), await account("malik")];
    const crewId = await crewOf(jade, malik);
    const { id } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/out-calls`, headers: jade.auth, payload: { note: "Le Zinc vers 22 h" } })).json() as { id: string };
    await app.inject({ method: "POST", url: `/v1/out-calls/${id}/reply`, headers: malik.auth, payload: { reply: "in" } });
    const radar = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: jade.auth })).json() as {
      calls: { replies: { userId: string; reply: string }[] }[];
      statuses: { userId: string; status: string }[];
    };
    expect(radar.calls[0]!.replies).toEqual([{ userId: malik.id, reply: "in" }]);
    expect(radar.statuses.map((s) => s.status).sort()).toEqual(["going_out", "going_out"]);
  });
});

describe("taking a call back (N-03)", () => {
  type Board = { tonight: string; calls: { id: string; userId: string; partyId: string | null; replies: { userId: string; reply: string }[] }[]; statuses: { userId: string; status: string }[] };
  const board = async (user: User, crewId: string) => (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/radar`, headers: user.auth })).json() as Board;
  const call = async (user: User, crewId: string, payload: Record<string, unknown> = {}) => app.inject({ method: "POST", url: `/v1/crews/${crewId}/out-calls`, headers: user.auth, payload });
  const callId = async (user: User, crewId: string) => ((await call(user, crewId)).json() as { id: string }).id;
  const setStatus = (user: User, night: string, status: string) => app.inject({ method: "PUT", url: "/v1/status", headers: user.auth, payload: { night, status } });
  const answer = (user: User, id: string, reply: string) => {
    clock += 60_000;
    return app.inject({ method: "POST", url: `/v1/out-calls/${id}/reply`, headers: user.auth, payload: { reply } });
  };
  const statusOf = async (user: User, crewId: string) => (await board(user, crewId)).statuses.find((s) => s.userId === user.id)?.status;
  const unread = async (user: User) => (await db.query("select 1 from notifications where user_id = $1 and kind = 'outCall' and read_at is null", [user.id])).length;

  it("goes away once I stay in, in every crew, and stops counting as unread", async () => {
    const [lea, tom] = [await account("lea"), await account("tom")];
    const [first, second] = [await crewOf(lea, tom), await crewOf(lea, tom)];
    for (const status of ["home", "unavailable"]) {
      await callId(lea, first);
      await callId(lea, second);
      expect(await unread(tom)).toBe(2);
      await setStatus(lea, (await board(lea, first)).tonight, status);
      expect((await board(tom, first)).calls).toEqual([]);
      expect((await board(tom, second)).calls).toEqual([]);
      expect(await unread(tom)).toBe(0);
    }
  });

  it("goes away with the status it came with", async () => {
    const [lea, tom] = [await account("lea"), await account("tom")];
    const crewId = await crewOf(lea, tom);
    await callId(lea, crewId);
    const { tonight } = await board(lea, crewId);
    await app.inject({ method: "DELETE", url: `/v1/status/${tonight}`, headers: lea.auth });
    expect((await board(tom, crewId)).calls).toEqual([]);
    expect(await unread(tom)).toBe(0);
  });

  it("stays while I may still go out, for another night, or once it is a party", async () => {
    const [lea, tom] = [await account("lea"), await account("tom")];
    const crewId = await crewOf(lea, tom);
    const id = await callId(lea, crewId);
    const { tonight } = await board(lea, crewId);
    await setStatus(lea, tonight, "maybe");
    await setStatus(lea, "2026-11-08", "home");
    // Someone else staying in takes nothing of Léa's away.
    await setStatus(tom, tonight, "home");
    expect((await board(tom, crewId)).calls.map((c) => c.id)).toEqual([id]);
    const partyId = randomUUID();
    await app.inject({ method: "POST", url: "/v1/parties", headers: lea.auth, payload: { id: partyId, crewId, name: "Zinc", mood: "party", kind: "party", startsAt: clock, endsAt: clock + 3_600_000 } });
    await app.inject({ method: "POST", url: `/v1/out-calls/${id}/party`, headers: lea.auth, payload: { partyId } });
    await setStatus(lea, tonight, "home");
    expect((await board(tom, crewId)).calls).toEqual([expect.objectContaining({ id, partyId })]);
  });

  it("does not turn 'not tonight' to one crew into a status for the others", async () => {
    const [lea, tom, ana] = [await account("lea"), await account("tom"), await account("ana")];
    const [mine, theirs] = [await crewOf(lea, ana), await crewOf(tom, lea)];
    await setStatus(lea, (await board(lea, mine)).tonight, "going_out");
    const id = await callId(tom, theirs);
    await answer(lea, id, "no");
    expect(await statusOf(lea, mine)).toBe("going_out");
    await answer(lea, id, "maybe");
    expect(await statusOf(lea, mine)).toBe("going_out");
    // Yes then no to the same call: I was going out before it, I still am.
    await answer(lea, id, "in");
    await answer(lea, id, "no");
    expect(await statusOf(lea, mine)).toBe("going_out");
    expect((await board(tom, theirs)).calls[0]!.replies).toEqual([{ userId: lea.id, reply: "no" }]);
  });

  it("keeps me out when I drop one call for another", async () => {
    const [lea, tom, ana] = [await account("lea"), await account("tom"), await account("ana")];
    const [first, second] = [await crewOf(tom, lea), await crewOf(ana, lea)];
    const [toms, anas] = [await callId(tom, first), await callId(ana, second)];
    await answer(lea, toms, "in");
    await answer(lea, anas, "in");
    await answer(lea, toms, "no");
    expect(await statusOf(lea, second)).toBe("going_out");
  });

  it("gives a status to whoever had none, and takes back a yes said by mistake", async () => {
    const [tom, lea, ana] = [await account("tom"), await account("lea"), await account("ana")];
    const crewId = await crewOf(tom, lea, ana);
    const id = await callId(tom, crewId);
    await answer(lea, id, "no");
    expect(await statusOf(lea, crewId)).toBe("home");
    await answer(lea, id, "in");
    expect(await statusOf(lea, crewId)).toBe("going_out");
    await answer(ana, id, "in");
    await answer(ana, id, "no");
    expect(await statusOf(ana, crewId)).toBe("home");
  });

  it("does not show the calls and replies of people who left", async () => {
    const [lea, tom, ana] = [await account("lea"), await account("tom"), await account("ana")];
    const crewId = await crewOf(tom, lea, ana);
    await callId(lea, crewId);
    const id = await callId(tom, crewId);
    await answer(ana, id, "in");
    for (const user of [lea, ana]) await app.inject({ method: "DELETE", url: `/v1/crews/${crewId}/members/me`, headers: user.auth });
    expect((await board(tom, crewId)).calls).toEqual([expect.objectContaining({ id, replies: [] })]);
  });

  it("takes the phone's own id, so a second try does not call twice", async () => {
    const [lea, tom] = [await account("lea"), await account("tom")];
    const crewId = await crewOf(lea, tom);
    const id = randomUUID();
    for (let i = 0; i < 2; i += 1) {
      const sent = await call(lea, crewId, { id, note: "Le Zinc" });
      expect([sent.statusCode, sent.json()]).toEqual([201, { id }]);
    }
    expect((await board(tom, crewId)).calls).toHaveLength(1);
    expect(await unread(tom)).toBe(1);
    // Someone else's id is not theirs to reuse.
    expect((await call(tom, crewId, { id })).statusCode).toBe(409);
  });
});

describe("SOS (N-28)", () => {
  it("alerts the crew with the location, and nobody outside it", async () => {
    const [jade, malik, stranger] = [await account("jade"), await account("malik"), await account("stranger")];
    await crewOf(jade, malik);
    await crewOf(stranger);
    const sent = await app.inject({ method: "POST", url: "/v1/sos", headers: jade.auth, payload: { location: { lat: 48.86, lng: 2.38, accuracy: 20 } } });
    expect(sent.statusCode).toBe(201);
    const seen = (await app.inject({ method: "GET", url: "/v1/sos", headers: malik.auth })).json() as { alerts: { name: string; location: { lat: number } | null }[] };
    expect(seen.alerts[0]).toMatchObject({ name: "jade", location: { lat: 48.86 } });
    const outside = (await app.inject({ method: "GET", url: "/v1/sos", headers: stranger.auth })).json() as { alerts: unknown[] };
    expect(outside.alerts).toEqual([]);
    const raw = JSON.stringify(await db.query("select * from sos_alerts"));
    expect(raw).not.toContain("48.86");
    const id = (sent.json() as { ids: string[] }).ids[0]!;
    await app.inject({ method: "POST", url: `/v1/sos/${id}/resolve`, headers: malik.auth });
    const [row] = await db.query<{ sealed_location: string | null }>("select sealed_location from sos_alerts where id = $1", [id]);
    expect(row!.sealed_location).toBeNull();
  });

  it("takes the phone's own id, so a retry on a bad network alerts nobody twice", async () => {
    const [jade, malik] = [await account("jade"), await account("malik")];
    await crewOf(jade, malik);
    await crewOf(jade, malik);
    const sos = (user: User, payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/v1/sos", headers: user.auth, payload });
    const heardBy = async (user: User) => (await db.query("select 1 from notifications where user_id = $1 and kind = 'sos'", [user.id])).length;
    const id = randomUUID();

    // The first answer was lost: the phone sends again while the first request may still be running.
    const answers = await Promise.all([sos(jade, { id }), sos(jade, { id })]);
    answers.push(await sos(jade, { id }));
    expect(answers.map((a) => a.statusCode)).toEqual([201, 201, 201]);
    const { ids } = answers[0]!.json() as { ids: string[] };
    expect(ids).toHaveLength(2);
    for (const answer of answers) expect(answer.json()).toEqual({ ids, reached: ["malik"] });
    expect(await db.query("select 1 from sos_alerts")).toHaveLength(2);
    expect(await heardBy(malik)).toBe(2);

    // A retry still in the queue once the alert is over does not start it again.
    for (const alert of ids) await app.inject({ method: "POST", url: `/v1/sos/${alert}/resolve`, headers: malik.auth });
    expect((await sos(jade, { id })).json()).toEqual({ ids, reached: ["malik"] });
    expect(((await app.inject({ method: "GET", url: "/v1/sos", headers: malik.auth })).json() as { alerts: unknown[] }).alerts).toEqual([]);

    // The id only means something for the person who sent it.
    const theirs = (await sos(malik, { id })).json() as { ids: string[] };
    expect(theirs.ids).toHaveLength(2);
    expect(theirs.ids.filter((alert) => ids.includes(alert))).toEqual([]);
    expect(await heardBy(jade)).toBe(2);
  });

  it("alerts every time when the app sends no id", async () => {
    const [jade, malik] = [await account("jade"), await account("malik")];
    await crewOf(jade, malik);
    const sos = async (payload: Record<string, unknown>) => (await app.inject({ method: "POST", url: "/v1/sos", headers: jade.auth, payload })).json() as { ids: string[] };
    const [first, second] = [await sos({}), await sos({})];
    expect(new Set([...first.ids, ...second.ids]).size).toBe(2);
    expect((await app.inject({ method: "POST", url: "/v1/sos", headers: jade.auth, payload: { id: "not-an-id" } })).statusCode).toBe(400);
  });
});
