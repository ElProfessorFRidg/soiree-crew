import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

const MIN = 60_000;
const H = 60 * MIN;
let clock = Date.UTC(2026, 10, 7, 21, 0);
let db: Db;
let app: FastifyInstance;
beforeEach(async () => {
  clock = Date.UTC(2026, 10, 7, 21, 0);
  db = await connectPglite();
  await migrate(db);
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s" });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
const call = (user: User, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: object) => app.inject({ method, url, headers: user.auth, ...(payload ? { payload } : {}) });
const post = (user: User, url: string, payload: object = {}) => call(user, "POST", url, payload);
async function get<T>(user: User, url: string): Promise<T> {
  const answer = await call(user, "GET", url);
  expect(answer.statusCode, `${url}: ${answer.body}`).toBe(200);
  return answer.json() as T;
}
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}
async function party(host: User, extra: object = {}) {
  const id = randomUUID();
  const answer = await post(host, "/v1/parties", { id, name: "Samedi", mood: "party", kind: "party", startsAt: clock - H, endsAt: clock + 5 * H, ...extra });
  expect(answer.statusCode, answer.body).toBe(201);
  return (answer.json() as { party: { id: string; crewId: string; withoutCrew: boolean } }).party;
}
const codeFor = async (user: User, partyId: string) => ((await post(user, `/v1/parties/${partyId}/invites`)).json() as { code: string }).code;
const scan = async (user: User, code: string) => {
  const answer = await post(user, `/v1/invites/${code}/accept`);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json() as { crewId: string; partyId?: string };
};
/** Jade's party, with Tom and Max who scanned her code. Nobody has a crew. */
async function night() {
  const [jade, tom, max] = [await account("jade"), await account("tom"), await account("max")];
  const { id, crewId } = await party(jade);
  const code = await codeFor(jade, id);
  await scan(tom, code);
  await scan(max, code);
  return { jade, tom, max, id, crewId, code };
}
const close = async (host: User, id: string) => expect((await post(host, `/v1/parties/${id}/close`)).statusCode).toBeLessThan(300);
const goingTo = async (user: User, id: string) => (await get<{ members: { userId: string; response: string }[] }>(user, `/v1/parties/${id}/live`)).members.filter((m) => m.response === "going").map((m) => m.userId).sort();

describe("a party without a crew", () => {
  it("starts with nobody's crew, and joins with one scan", async () => {
    const { jade, tom, max, id } = await night();
    for (const user of [jade, tom, max]) {
      expect(await goingTo(user, id)).toEqual([jade.id, tom.id, max.id].sort());
      const { parties } = await get<{ parties: { id: string; withoutCrew: boolean; myResponse: string }[] }>(user, "/v1/parties");
      expect(parties).toMatchObject([{ id, withoutCrew: true, myResponse: "going" }]);
      // Nothing that looks like a crew appears anywhere.
      expect((await get<{ crews: unknown[] }>(user, "/v1/crews")).crews).toEqual([]);
    }
    expect((await get<{ parties: { host: boolean }[] }>(jade, "/v1/parties")).parties[0]!.host).toBe(true);
  });

  it("lets anyone there bring a friend, with the same code all night", async () => {
    const { tom, id } = await night();
    const code = await codeFor(tom, id);
    expect(await codeFor(tom, id)).toBe(code);
    const lea = await account("lea");
    await scan(lea, code);
    expect(await goingTo(lea, id)).toContain(lea.id);
  });

  it("brings in what the newcomer already drank", async () => {
    const { jade, id, code } = await night();
    const lea = await account("lea");
    const drink = { id: randomUUID(), kind: "pint", presetId: "m-pint", volumeMl: 500, abv: 0.05, withFood: false, consumedAt: clock - 20 * MIN, loggedAt: clock };
    await post(lea, "/v1/mutations", { mutations: [{ key: randomUUID(), mutation: { kind: "drink.add", drink } }] });
    await scan(lea, code);
    const live = await get<{ members: { userId: string; drinks: number }[] }>(jade, `/v1/parties/${id}/live`);
    expect(live.members.find((m) => m.userId === lea.id)?.drinks).toBe(1);
  });

  it("does not make crew mates of people who met once", async () => {
    const { jade, tom, max } = await night();
    const crewMates = await db.query("select 1 from crew_members x join crew_members y on y.crew_id = x.crew_id and y.user_id <> x.user_id where x.user_id = any($1::uuid[])", [[jade.id, tom.id, max.id]]);
    expect(crewMates).toHaveLength(0);
    // Tom's profile shows Max exactly what it shows a stranger.
    const stranger = await account("zoe");
    expect((await call(tom, "PUT", "/v1/me/profile", { preset: "friends" })).statusCode).toBe(200);
    const seen = async (user: User) => {
      const answer = await call(user, "GET", `/v1/users/${tom.id}/profile`);
      return { status: answer.statusCode, body: answer.body };
    };
    expect(await seen(max)).toEqual(await seen(stranger));
  });

  it("gives guests the pot, the round, the game, the album and the recap", async () => {
    const { jade, tom, max, id, crewId } = await night();
    const poolId = randomUUID();
    expect((await get<{ pools: unknown[] }>(tom, `/v1/crews/${crewId}/pools`)).pools).toEqual([]);
    expect((await post(tom, `/v1/crews/${crewId}/pools`, { id: poolId, name: "Samedi", currency: "EUR", partyId: id, memberIds: [jade.id, tom.id, max.id] })).statusCode).toBe(201);
    expect((await post(max, `/v1/pools/${poolId}/expenses`, { id: randomUUID(), description: "Pizzas", payerId: max.id, amount: 3000, currency: "EUR", split: { kind: "equal", members: [jade.id, tom.id, max.id] } })).statusCode).toBe(201);
    expect((await get<{ pools: { myBalance: number }[] }>(tom, `/v1/crews/${crewId}/pools`)).pools).toMatchObject([{ myBalance: -1000 }]);
    await get(tom, `/v1/parties/${id}/rounds`);
    await get(tom, `/v1/parties/${id}/spend`);
    await get(tom, `/v1/parties/${id}/photos`);
    const game = { id: randomUUID(), crewId, partyId: id, gameId: "verdict", playedAt: clock, members: [{ userId: tom.id, penalties: 1 }, { userId: max.id, penalties: 3 }], guests: [] };
    expect((await post(tom, "/v1/games/results", game)).json()).toMatchObject({ winnerId: tom.id });
    expect((await post(tom, "/v1/cheers", { crewId, partyId: id })).json()).toMatchObject({ matched: false });
    expect((await post(max, "/v1/cheers", { crewId, partyId: id })).json()).toMatchObject({ matched: true, withName: "tom" });
    await post(jade, `/v1/parties/${id}/close`);
    await get(tom, `/v1/parties/${id}/recap`);
    expect((await get<{ recaps: { id: string }[] }>(tom, "/v1/recaps")).recaps.map((r) => r.id)).toEqual([id]);
  });

  it("counts in the recap whoever scanned the code, even with nothing written down", async () => {
    const { jade, tom, max, id } = await night();
    await close(jade, id);
    const recap = await get<{ participants: { userId: string }[] }>(jade, `/v1/parties/${id}/recap`);
    expect(recap.participants.map((p) => p.userId).sort()).toEqual([jade.id, tom.id, max.id].sort());
  });

  it("stays closed to people who are not in it", async () => {
    const { jade, tom, id, crewId } = await night();
    const zoe = await account("zoe");
    for (const url of [`/v1/parties/${id}/live`, `/v1/parties/${id}/recap`, `/v1/parties/${id}/photos`, `/v1/parties/${id}/rounds`, `/v1/parties/${id}/spend`, `/v1/crews/${crewId}/pools`, `/v1/crews/${crewId}/leaderboard`]) {
      expect((await call(zoe, "GET", url)).statusCode, url).toBe(404);
    }
    expect((await post(zoe, `/v1/parties/${id}/invites`)).statusCode).toBe(404);
    expect((await post(zoe, "/v1/cheers", { crewId, partyId: id })).statusCode).toBe(404);
    expect((await post(zoe, `/v1/parties/${id}/keep`, { name: "Moi" })).statusCode).toBe(404);
    expect((await post(tom, `/v1/crews/${crewId}/pools`, { id: randomUUID(), name: "X", currency: "EUR", partyId: id, memberIds: [tom.id, zoe.id] })).statusCode).toBe(400);
    expect((await get<{ recaps: unknown[] }>(zoe, "/v1/recaps")).recaps).toEqual([]);
    // Declining takes the night away with it.
    await post(tom, `/v1/parties/${id}/response`, { response: "declined" });
    expect((await call(tom, "GET", `/v1/parties/${id}/photos`)).statusCode).toBe(404);
    expect((await get<{ parties: unknown[] }>(jade, "/v1/parties")).parties).toHaveLength(1);
  });

  it("refuses a code once the party is over, and for someone the host blocked", async () => {
    const { jade, id, code } = await night();
    const [lea, zoe] = [await account("lea"), await account("zoe")];
    await db.query("insert into blocks (blocker, blocked, at) values ($1, $2, $3)", [jade.id, lea.id, clock]);
    expect((await post(lea, `/v1/invites/${code}/accept`)).statusCode).toBe(404);
    await post(jade, `/v1/parties/${id}/close`);
    expect((await post(zoe, `/v1/invites/${code}/accept`)).statusCode).toBe(409);
    expect((await post(jade, `/v1/parties/${id}/invites`)).statusCode).toBe(409);
  });

  it("says who invites on the web page, and nothing about who is there", async () => {
    const { code } = await night();
    const page = await app.inject({ method: "GET", url: `/i/${code}`, headers: { "accept-language": "fr" } });
    expect(page.body).toContain("jade t&#39;invite : Samedi");
    expect(page.body).toContain("3 personnes y sont");
    expect(page.body).not.toContain("tom");
  });

  it("survives the host deleting their account", async () => {
    const { jade, tom, id } = await night();
    expect((await call(jade, "DELETE", "/v1/me")).statusCode).toBe(204);
    expect(await goingTo(tom, id)).toHaveLength(2);
  });
});

describe("a code for a crew's party", () => {
  it("brings in a guest, is made by the crew only, and keeps a crew mate in the crew", async () => {
    const [jade, tom, lea] = [await account("jade"), await account("tom"), await account("lea")];
    const crewId = ((await post(jade, "/v1/crews", { name: "Crew" })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await post(jade, `/v1/crews/${crewId}/invites`)).json() as { code: string };
    expect((await scan(tom, code)).partyId).toBeUndefined();
    const { id } = await party(jade, { crewId });
    const partyCode = await codeFor(jade, id);
    await scan(tom, partyCode);
    await scan(lea, partyCode);
    const rows = await db.query<{ user_id: string; guest: boolean }>("select user_id, guest from party_members where party_id = $1 and response = 'going'", [id]);
    expect(Object.fromEntries(rows.map((r) => [r.user_id, r.guest]))).toEqual({ [jade.id]: false, [tom.id]: false, [lea.id]: true });
    expect((await get<{ crews: unknown[] }>(lea, "/v1/crews")).crews).toEqual([]);
    expect((await post(lea, `/v1/parties/${id}/invites`)).statusCode).toBe(403);
    expect((await post(jade, `/v1/parties/${id}/keep`, { name: "Encore" })).statusCode).toBe(409);
  });
});

describe("keeping the group", () => {
  const offers = (user: User) => get<{ crewOffers: { crewId: string; name: string; from: string; members: number }[]; total: number }>(user, "/v1/invitations");
  const crewsOf = async (user: User) => (await get<{ crews: { id: string; name: string; members: { id: string }[] }[] }>(user, "/v1/crews")).crews;

  it("makes a crew of the night, and asks each person before they are in it", async () => {
    const { jade, tom, max, id, crewId } = await night();
    await close(jade, id);
    const kept = await post(jade, `/v1/parties/${id}/keep`, { name: "Les Quais" });
    expect(kept.json()).toEqual({ crewId, asked: 2 });
    expect(await crewsOf(jade)).toMatchObject([{ id: crewId, name: "Les Quais", members: [{ id: jade.id }] }]);
    expect(await crewsOf(tom)).toEqual([]);
    expect(await offers(tom)).toMatchObject({ crewOffers: [{ crewId, name: "Les Quais", from: "jade", members: 1 }], total: 0 });

    await post(tom, `/v1/crew-offers/${crewId}`, { accept: true });
    await post(max, `/v1/crew-offers/${crewId}`, { accept: false });
    expect((await crewsOf(tom))[0]!.members.map((m) => m.id).sort()).toEqual([jade.id, tom.id].sort());
    expect(await crewsOf(max)).toEqual([]);
    expect((await offers(max)).crewOffers).toEqual([]);
    // Everyone keeps the night, whatever they answered.
    expect(await goingTo(max, id)).toHaveLength(3);
    const { parties } = await get<{ parties: { withoutCrew: boolean }[] }>(tom, "/v1/parties");
    expect(parties).toMatchObject([{ withoutCrew: false }]);
  });

  it("is the host's to do, once, and an answer counts once", async () => {
    const { jade, tom, max, id, crewId } = await night();
    await close(jade, id);
    expect((await post(tom, `/v1/parties/${id}/keep`, { name: "A moi" })).statusCode).toBe(403);
    expect((await post(tom, `/v1/crew-offers/${crewId}`, { accept: true })).statusCode).toBe(404);
    await post(jade, `/v1/parties/${id}/keep`, { name: "Les Quais" });
    expect((await post(jade, `/v1/parties/${id}/keep`, { name: "Encore" })).statusCode).toBe(409);
    await post(max, `/v1/crew-offers/${crewId}`, { accept: false });
    expect((await post(max, `/v1/crew-offers/${crewId}`, { accept: true })).statusCode).toBe(404);
  });
});

/** Two people who know each other, in a crew, with a party anybody can be brought to. */
async function crewNight() {
  const [jade, sam, tom] = [await account("jade"), await account("sam"), await account("tom")];
  const { crew } = (await post(jade, "/v1/crews", { name: "Les Quais" })).json() as { crew: { id: string } };
  await scan(sam, ((await post(jade, `/v1/crews/${crew.id}/invites`)).json() as { code: string }).code);
  const { id } = await party(jade, { crewId: crew.id });
  await scan(tom, await codeFor(jade, id));
  return { jade, sam, tom, id, crewId: crew.id };
}
const iban = async (user: User) => expect((await call(user, "PUT", "/v1/me/payment", { iban: "FR7630006000011234567890189" })).statusCode).toBeLessThan(300);
const DAY = 24 * H;

describe("what a guest of one night can reach", () => {
  it("never reads the IBAN of someone it was put in a pot with", async () => {
    const { jade, sam, tom, id, crewId } = await crewNight();
    await iban(jade);
    await iban(sam);
    const pot = (memberIds: string[]) => ({ id: randomUUID(), name: "Pot", currency: "EUR", partyId: id, memberIds });
    // Sam never said they were coming: a guest cannot name them.
    expect((await post(tom, `/v1/crews/${crewId}/pools`, pot([sam.id]))).statusCode).toBe(400);
    const mine = pot([jade.id]);
    expect((await post(tom, `/v1/crews/${crewId}/pools`, mine)).statusCode).toBe(201);
    const seen = async (user: User) => (await get<{ members: { userId: string; payment: unknown }[] }>(user, `/v1/pools/${mine.id}`)).members.find((m) => m.userId === jade.id)!.payment;
    expect(await seen(tom)).toBeNull();
    // Owing money that they typed themself changes nothing.
    const expense = (by: User) => post(by, `/v1/pools/${mine.id}/expenses`, { id: randomUUID(), payerId: jade.id, amount: 2000, currency: "EUR", description: "Pizza", split: { kind: "equal", members: [jade.id, tom.id] } });
    expect((await expense(tom)).statusCode).toBe(201);
    expect(await seen(tom)).toBeNull();
    // Jade asks for the money back in the pot: Tom sees where to send it.
    expect((await expense(jade)).statusCode).toBe(201);
    expect(await seen(tom)).toMatchObject({ iban: "FR7630006000011234567890189" });
    // Months later, no new pot with these people.
    await close(jade, id);
    clock += 90 * DAY;
    expect((await post(tom, `/v1/crews/${crewId}/pools`, pot([jade.id]))).statusCode).toBe(404);
  });

  it("leaves the pot behind when leaving the crew", async () => {
    const { jade, sam, crewId } = await crewNight();
    expect((await post(jade, `/v1/crews/${crewId}/pools`, { id: randomUUID(), name: "Pot", currency: "EUR", memberIds: [sam.id] })).statusCode).toBe(201);
    expect((await get<{ pools: unknown[] }>(sam, `/v1/crews/${crewId}/pools`)).pools).toHaveLength(1);
    await call(sam, "DELETE", `/v1/crews/${crewId}/members/me`);
    expect((await call(sam, "GET", `/v1/crews/${crewId}/pools`)).statusCode).toBe(404);
  });

  it("writes on the crew's board for that night only, and only about who was there", async () => {
    const { jade, sam, tom, id, crewId } = await crewNight();
    const game = (who: User) => ({ id: randomUUID(), crewId, partyId: id, gameId: "neverEver", playedAt: clock, members: [{ userId: who.id, penalties: 0 }, { userId: tom.id, penalties: 1 }], guests: [] });
    expect((await post(tom, "/v1/games/results", game(sam))).statusCode).toBe(403);
    expect((await post(tom, "/v1/games/results", game(jade))).statusCode).toBe(201);
    expect(await db.query("select members, guests from game_results")).toEqual([{ members: 1, guests: 1 }]);
    await close(jade, id);
    clock += 20 * H;
    expect((await post(tom, "/v1/games/results", game(jade))).statusCode).toBe(403);
    clock += 60 * DAY;
    expect((await post(tom, "/v1/games/results", game(jade))).statusCode).toBe(404);
  });

  it("calls the people of the party for help that night, not for good", async () => {
    const { jade, tom, id } = await crewNight();
    const sos = () => post(tom, "/v1/sos", { partyId: id });
    expect((await sos()).json()).toMatchObject({ reached: ["jade"] });
    await close(jade, id);
    clock += 3 * H;
    expect((await sos()).statusCode).toBe(201);
    clock += 40 * DAY;
    expect((await sos()).statusCode).toBe(409);
  });

  it("says where they live themselves, and nobody else's home", async () => {
    const { jade, tom, id } = await crewNight();
    const home = (host: User) => call(tom, "PUT", `/v1/parties/${id}/place`, { place: { kind: "home", hostId: host.id } });
    expect((await home(jade)).statusCode).toBe(404);
    expect((await home(tom)).statusCode).toBe(200);
  });

  it("cheers with the people of the party while it lasts", async () => {
    const { jade, sam, tom, id, crewId } = await crewNight();
    const knock = (user: User) => post(user, "/v1/cheers", { crewId, partyId: id });
    await post(sam, "/v1/cheers", { crewId });
    // Sam is in the crew, not at the party.
    expect((await knock(tom)).json()).toEqual({ matched: false });
    expect((await knock(jade)).json()).toMatchObject({ matched: true });
    await close(jade, id);
    expect((await knock(tom)).statusCode).toBe(409);
  });

  it("can report, to the operator rather than to the host", async () => {
    const { sam, tom, id, crewId } = await crewNight();
    const report = (user: User) => post(user, "/v1/reports", { targetKind: "party", targetId: id, reason: "other" });
    expect((await report(tom)).statusCode).toBeLessThan(300);
    expect((await report(sam)).statusCode).toBeLessThan(300);
    expect(await db.query("select reporter, crew_id from reports order by crew_id nulls first")).toEqual([{ reporter: tom.id, crew_id: null }, { reporter: sam.id, crew_id: crewId }]);
  });

  it("is out as soon as the host blocks them, and so are their codes", async () => {
    const { jade, tom, max, id, code } = await night();
    const toms = await codeFor(tom, id);
    expect((await post(jade, `/v1/users/${tom.id}/block`)).statusCode).toBe(200);
    expect(await goingTo(max, id)).toEqual([jade.id, max.id].sort());
    expect((await call(tom, "GET", `/v1/parties/${id}/live`)).statusCode).toBe(404);
    expect((await post(tom, `/v1/invites/${code}/accept`)).statusCode).toBe(404);
    expect((await post(await account("lea"), `/v1/invites/${toms}/accept`)).statusCode).toBe(404);
  });
});

describe("a kept group", () => {
  async function kept() {
    const people = await night();
    expect((await post(people.jade, `/v1/parties/${people.id}/keep`, { name: "Les Quais" })).statusCode).toBe(400);
    await close(people.jade, people.id);
    expect((await post(people.jade, `/v1/parties/${people.id}/keep`, { name: "Les Quais" })).statusCode).toBe(201);
    return people;
  }

  it("does not show its first night to someone who was not there", async () => {
    const { jade, tom, max, id, crewId } = await kept();
    await post(tom, `/v1/crew-offers/${crewId}`, { accept: true });
    await post(max, `/v1/crew-offers/${crewId}`, { accept: false });
    await post(jade, `/v1/parties/${id}/quotes`, { id: randomUUID(), text: "On reste encore un peu" });
    const lea = await account("lea");
    await scan(lea, ((await post(jade, `/v1/crews/${crewId}/invites`)).json() as { code: string }).code);
    for (const page of ["recap", "live"]) {
      expect((await call(lea, "GET", `/v1/parties/${id}/${page}`)).statusCode).toBe(404);
      for (const user of [jade, tom, max]) expect((await call(user, "GET", `/v1/parties/${id}/${page}`)).statusCode).toBe(200);
    }
    const feed = async (user: User) => JSON.stringify(await get(user, `/v1/crews/${crewId}/feed`));
    expect(await feed(tom)).toContain("Samedi");
    expect(await feed(lea)).not.toContain("Samedi");
  });

  it.each(["leaves", "deletes their account"])("gives the night back to the others when the host %s before anyone said yes", async (how) => {
    const { jade, tom, max, id, crewId } = await kept();
    await call(jade, "DELETE", how === "leaves" ? `/v1/crews/${crewId}/members/me` : "/v1/me");
    for (const user of [tom, max]) {
      expect((await call(user, "GET", `/v1/parties/${id}/recap`)).statusCode).toBe(200);
      expect((await get<{ crewOffers?: unknown[] }>(user, "/v1/parties")).crewOffers ?? []).toEqual([]);
    }
    if (how === "leaves") expect((await call(jade, "GET", `/v1/parties/${id}/recap`)).statusCode).toBe(200);
    // One of the two holds it now, and may keep the group in turn.
    const [row] = await db.query<{ created_by: string; crew_id: string }>("select created_by, crew_id from parties where id = $1", [id]);
    const [heir, other] = row!.created_by === tom.id ? [tom, max] : [max, tom];
    expect(row!.created_by).toBe(heir.id);
    expect((await post(heir, `/v1/parties/${id}/keep`, { name: "Encore" })).json()).toMatchObject({ asked: how === "leaves" ? 2 : 1 });
    expect((await post(other, `/v1/crew-offers/${row!.crew_id}`, { accept: true })).statusCode).toBe(200);
  });

  it("keeps the night of someone who said yes, then left", async () => {
    const { tom, id, crewId } = await kept();
    await post(tom, `/v1/crew-offers/${crewId}`, { accept: true });
    await call(tom, "DELETE", `/v1/crews/${crewId}/members/me`);
    expect((await call(tom, "GET", `/v1/parties/${id}/recap`)).statusCode).toBe(200);
  });

  it("asks nobody the host blocked since", async () => {
    const { jade, tom, crewId } = await kept();
    await post(tom, `/v1/users/${jade.id}/block`);
    expect((await post(tom, `/v1/crew-offers/${crewId}`, { accept: true })).statusCode).toBe(404);
  });

  it("is no crew before it is kept: no listing, no crew code, no export", async () => {
    const { jade, crewId } = await night();
    expect((await call(jade, "PATCH", `/v1/crews/${crewId}/settings`, { open: true })).statusCode).toBe(404);
    expect((await post(jade, `/v1/crews/${crewId}/invites`)).statusCode).toBe(404);
    expect((await get<{ crews: unknown[] }>(jade, "/v1/me/export")).crews).toEqual([]);
  });
});
