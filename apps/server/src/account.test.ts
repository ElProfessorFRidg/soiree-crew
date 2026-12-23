import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Context } from "./context";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

let db: Db;
let ctx: Context;
let app: FastifyInstance;
let live: LiveHub;
let dir: string;
const clock = Date.UTC(2026, 10, 7, 21, 0);

beforeEach(async () => {
  db = await connectPglite();
  await migrate(db);
  live = new LiveHub();
  dir = mkdtempSync(join(tmpdir(), "crew-account-"));
  ctx = { db, sealer: new Sealer(randomBytes(32).toString("base64")), live, now: () => clock, publicUrl: "https://crew.test", hashSecret: "s", uploadDir: dir };
  app = await buildApp(ctx);
});
afterEach(async () => {
  await app.close();
  await db.close();
});

async function signUp(username: string) {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username, deviceLabel: "iPhone" } })).json() as {
    user: { id: string };
    token: string;
  };
  return { id: body.user.id, token: body.token, auth: { authorization: `Bearer ${body.token}` } };
}

describe("sessions (SEC-07)", () => {
  it("lists sessions with the current one marked, and signing out ends it on the server", async () => {
    const jade = await signUp("jade");
    const { code } = (await app.inject({ method: "POST", url: "/v1/sessions/transfer-code", headers: jade.auth })).json() as { code: string };
    const heard: string[] = [];
    live.add(jade.id, { send: (data) => heard.push(data) });
    const second = (await app.inject({ method: "POST", url: "/v1/sessions/claim", payload: { code, deviceLabel: "Pixel" } })).json() as { token: string };
    expect(heard.some((m) => m.includes("security.newDevice"))).toBe(true);

    const list = (await app.inject({ method: "GET", url: "/v1/sessions", headers: jade.auth })).json() as { sessions: { deviceLabel: string; current: boolean }[] };
    expect(list.sessions).toHaveLength(2);
    expect(list.sessions.find((s) => s.current)?.deviceLabel).toBe("iPhone");

    const secondAuth = { authorization: `Bearer ${second.token}` };
    expect((await app.inject({ method: "DELETE", url: "/v1/sessions/current", headers: secondAuth })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/v1/me", headers: secondAuth })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/me", headers: jade.auth })).statusCode).toBe(200);
  });

  it("rate-limits guessing transfer codes", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await app.inject({ method: "POST", url: "/v1/sessions/claim", payload: { code: "AAAAAAAAAA" } })).statusCode);
    }
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("export (N-17, SEC-08)", () => {
  it("returns my data decrypted and nothing about other people's drinks", async () => {
    const jade = await signUp("jade");
    const malik = await signUp("malik");
    const drink = (user: { auth: Record<string, string> }, volumeMl: number) =>
      app.inject({
        method: "POST",
        url: "/v1/mutations",
        headers: user.auth,
        payload: {
          mutations: [
            {
              key: randomUUID(),
              mutation: { kind: "drink.add", drink: { id: randomUUID(), presetId: "m-pint", kind: "pint", volumeMl, abv: 0.05, consumedAt: clock, loggedAt: clock, withFood: false } },
            },
          ],
        },
      });
    await drink(jade, 500);
    await drink(malik, 330);
    await app.inject({ method: "PUT", url: "/v1/me/payment", headers: jade.auth, payload: { iban: "FR7630006000011234567890189" } });

    const data = (await app.inject({ method: "GET", url: "/v1/me/export", headers: jade.auth })).json() as {
      account: { username: string };
      drinks: { volumeMl: number }[];
      paymentDetails: { iban: string };
    };
    expect(data.account.username).toBe("jade");
    expect(data.drinks.map((d) => d.volumeMl)).toEqual([500]);
    expect(data.paymentDetails.iban).toBe("FR7630006000011234567890189");
  });
});

describe("email and password (O-01)", () => {
  const signUpWith = (username: string, email: string, password: string) =>
    app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username, email, password } });
  const signIn = (login: string, password: string) => app.inject({ method: "POST", url: "/v1/sessions/password", payload: { login, password, deviceLabel: "Pixel" } });

  it("signs in with the email or the username, and keeps the email sealed", async () => {
    expect((await signUpWith("jade", "Jade@Example.com", "long enough pass")).statusCode).toBe(201);
    expect((await signIn("jade@example.com", "long enough pass")).statusCode).toBe(201);
    expect((await signIn("JADE", "long enough pass")).statusCode).toBe(201);
    const stored = await db.query<{ email_sealed: string; email_lookup: string; password_hash: string }>("select * from credentials");
    expect(JSON.stringify(stored)).not.toContain("example.com");
    expect(stored[0]!.password_hash.startsWith("scrypt$")).toBe(true);
  });

  it("answers the same for an unknown login and a wrong password", async () => {
    await signUpWith("jade", "jade@example.com", "long enough pass");
    const wrong = await signIn("jade@example.com", "not the password");
    const unknown = await signIn("nobody@example.com", "not the password");
    expect([wrong.statusCode, unknown.statusCode]).toEqual([401, 401]);
    expect(wrong.json()).toEqual(unknown.json());
  });

  it("refuses a short password, an email without password and a taken email", async () => {
    expect((await signUpWith("jade", "jade@example.com", "short")).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username: "jade", displayName: "Jade", email: "jade@example.com" } })).statusCode).toBe(400);
    await signUpWith("jade", "jade@example.com", "long enough pass");
    const again = await signUpWith("theo", "JADE@example.com", "long enough pass");
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: "email_taken" });
  });

  it("adds credentials later, and changing them needs the current password", async () => {
    const jade = await signUp("jade");
    expect((await app.inject({ method: "GET", url: "/v1/me/credentials", headers: jade.auth })).json()).toEqual({ hasPassword: false, email: null, apple: false });
    const put = (payload: object) => app.inject({ method: "PUT", url: "/v1/me/credentials", headers: jade.auth, payload });
    expect((await put({ email: "jade@example.com", password: "first password" })).statusCode).toBe(200);
    expect((await put({ email: null, password: "second password" })).statusCode).toBe(403);
    expect((await put({ email: null, password: "second password", currentPassword: "first password" })).statusCode).toBe(200);
    expect((await signIn("jade@example.com", "second password")).statusCode).toBe(401);
    expect((await signIn("jade", "second password")).statusCode).toBe(201);
    const exported = (await app.inject({ method: "GET", url: "/v1/me/export", headers: jade.auth })).json() as { account: { email: string | null } };
    expect(exported.account.email).toBeNull();
  });

  it("rate-limits password guesses on one login", async () => {
    await signUpWith("jade", "jade@example.com", "long enough pass");
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await signIn("jade", `guess number ${i}`)).statusCode);
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("error answers (red team AC-10)", () => {
  it("keeps Fastify's 4xx and turns a malformed id into a 404, never a 500", async () => {
    const jade = await signUp("jade");
    const empty = await app.inject({ method: "POST", url: "/v1/sessions/transfer-code", headers: { ...jade.auth, "content-type": "application/json" }, payload: "" });
    expect(empty.statusCode).toBe(400);
    const big = await app.inject({ method: "POST", url: "/v1/accounts", headers: { "content-type": "application/json" }, payload: JSON.stringify({ username: "x".repeat(600_000) }) });
    expect(big.statusCode).toBe(413);
    const bad = await app.inject({ method: "POST", url: "/v1/drinks/not-a-uuid/confirm", headers: jade.auth });
    expect(bad.statusCode).toBe(404);
  });
});

describe("health consent withdrawal (SEC-08)", () => {
  it("drops the body profile and leaves drinks as empty tombstones the other phones sync away", async () => {
    const jade = await signUp("jade");
    const drinkId = randomUUID();
    await app.inject({
      method: "POST",
      url: "/v1/mutations",
      headers: jade.auth,
      payload: {
        mutations: [
          { key: randomUUID(), mutation: { kind: "profile.set", profile: { weightKg: 60, bodyModel: "female", declaredBody: "female", healthConsentAt: clock } } },
          { key: randomUUID(), mutation: { kind: "drink.add", drink: { id: drinkId, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt: clock, loggedAt: clock, withFood: false } } },
        ],
      },
    });
    expect((await app.inject({ method: "DELETE", url: "/v1/me/health", headers: jade.auth })).statusCode).toBe(204);

    const rows = await db.query<{ sealed: string; consumed_at: number; deleted_at: number | null }>("select sealed, consumed_at, deleted_at from drinks where id = $1", [drinkId]);
    expect(rows[0]).toMatchObject({ sealed: "", consumed_at: 0, deleted_at: clock });
    expect(await db.query("select 1 from body_profiles")).toHaveLength(0);

    const sync = (await app.inject({ method: "GET", url: "/v1/sync?since=0", headers: jade.auth })).json() as { drinks: { id: string; deleted?: boolean }[]; profile: unknown };
    expect(sync.drinks).toEqual([{ id: drinkId, deleted: true }]);
    expect(sync.profile).toBeNull();
    const exported = (await app.inject({ method: "GET", url: "/v1/me/export", headers: jade.auth })).json() as { drinks: unknown[] };
    expect(exported.drinks).toEqual([]);
  });

  /** The same account on a phone that was away when the consent was withdrawn. */
  async function secondPhone(first: { auth: { authorization: string } }) {
    const { code } = (await app.inject({ method: "POST", url: "/v1/sessions/transfer-code", headers: first.auth })).json() as { code: string };
    const { token } = (await app.inject({ method: "POST", url: "/v1/sessions/claim", payload: { code, deviceLabel: "Pixel" } })).json() as { token: string };
    return { authorization: `Bearer ${token}` };
  }
  const pull = async (auth: { authorization: string }, since = 0) =>
    (await app.inject({ method: "GET", url: `/v1/sync?since=${since}`, headers: auth })).json() as {
      healthWithdrawnAt?: number | null;
      profile: { weightKg: number } | null;
      preferences: { currency?: string } | null;
      drinks: { id: string; deleted?: boolean }[];
      water: { id: string; deleted?: boolean }[];
    };
  const push = async (auth: { authorization: string }, ...mutations: object[]) => {
    const res = await app.inject({ method: "POST", url: "/v1/mutations", headers: auth, payload: { mutations: mutations.map((mutation) => ({ key: randomUUID(), mutation })) } });
    expect(res.statusCode).toBe(200);
    return (res.json() as { results: { status: string; reason?: string }[] }).results.map((r) => r.reason ?? r.status);
  };
  const addDrink = (id: string, consumedAt: number, loggedAt = consumedAt) => ({
    kind: "drink.add",
    drink: { id, presetId: "m-pint", kind: "pint", volumeMl: 500, abv: 0.05, consumedAt, loggedAt, withFood: false },
  });
  const setProfile = (healthConsentAt: number) => ({ kind: "profile.set", profile: { weightKg: 60, bodyModel: "female", declaredBody: "female", healthConsentAt } });

  it("tells every phone of the account when it happened, at once and in every sync", async () => {
    const jade = await signUp("jade");
    const pixel = await secondPhone(jade);
    expect((await pull(pixel)).healthWithdrawnAt).toBeNull();
    const heard: string[] = [];
    live.add(jade.id, { send: (data) => heard.push(data) });
    expect((await app.inject({ method: "DELETE", url: "/v1/me/health", headers: jade.auth })).statusCode).toBe(204);
    expect(heard).toEqual([JSON.stringify({ type: "sync", reason: "own_write" })]);
    expect((await pull(pixel)).healthWithdrawnAt).toBe(clock);
    // A phone whose cursor is already past it hears it too.
    expect((await pull(pixel, clock + 3_600_000)).healthWithdrawnAt).toBe(clock);
    const exported = (await app.inject({ method: "GET", url: "/v1/me/export", headers: jade.auth })).json() as { account: { health_withdrawn_at: number } };
    expect(exported.account.health_withdrawn_at).toBe(clock);
  });

  it("takes nothing older back from a phone that was away, and everything again after a new consent", async () => {
    const jade = await signUp("jade");
    const pixel = await secondPhone(jade);
    const [known, water] = [randomUUID(), randomUUID()];
    await push(jade.auth, setProfile(clock - 5_000), addDrink(known, clock - 4_000), { kind: "water.add", water: { id: water, at: clock - 4_000 } });
    await app.inject({ method: "DELETE", url: "/v1/me/health", headers: jade.auth });

    const answers = await push(
      pixel,
      setProfile(clock - 5_000),
      setProfile(clock),
      addDrink(known, clock - 4_000),
      { kind: "water.add", water: { id: water, at: clock - 4_000 } },
      // Logged on the Pixel before the withdrawal and never sent until now.
      addDrink(randomUUID(), clock - 3_000),
      { kind: "water.add", water: { id: randomUUID(), at: clock - 3_000 } },
      { kind: "preferences.set", patch: { currency: "CHF" } },
    );
    expect(answers).toEqual(["erased", "erased", "erased", "erased", "erased", "erased", "accepted"]);
    const after = await pull(jade.auth);
    expect(after).toMatchObject({ profile: null, preferences: { currency: "CHF" }, drinks: [{ id: known, deleted: true }], water: [{ id: water, deleted: true }] });
    expect(await db.query("select 1 from drinks where sealed <> ''")).toHaveLength(0);

    // Logged after it, one of them for an hour before.
    expect(await push(pixel, setProfile(clock + 1), addDrink(randomUUID(), clock - 3_600_000, clock + 1), { kind: "water.add", water: { id: randomUUID(), at: clock + 1 } })).toEqual(["accepted", "accepted", "accepted"]);
    const again = await pull(jade.auth);
    expect(again.profile).toMatchObject({ weightKg: 60 });
    expect(again.healthWithdrawnAt).toBe(clock);
    expect(again.drinks.filter((d) => !d.deleted)).toHaveLength(1);
  });
});

describe("account deletion (O-07)", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400), Buffer.from([0xff, 0xd9])]).toString("base64");
  const jpegs = () => readdirSync(dir).filter((name) => name.endsWith(".jpg"));

  it("leaves what I made for the crew to the others, without an author, and takes my files with me", async () => {
    const [malik, ines, jade] = [await signUp("malik"), await signUp("ines"), await signUp("jade")];
    const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: malik.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: malik.auth })).json() as { code: string };
    for (const u of [ines, jade]) await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: u.auth });

    const [venueId, poolId, expenseId, checkInId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const post = (url: string, payload: object) => app.inject({ method: "POST", url, headers: jade.auth, payload });
    expect((await post(`/v1/crews/${crewId}/venues`, { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 })).statusCode).toBe(201);
    expect((await post(`/v1/crews/${crewId}/pools`, { id: poolId, name: "Week-end", currency: "EUR", memberIds: [malik.id, ines.id] })).statusCode).toBe(201);
    const expense = { id: expenseId, payerId: malik.id, amount: 2000, currency: "EUR", description: "Courses", split: { kind: "equal", members: [malik.id, ines.id] } };
    expect((await post(`/v1/pools/${poolId}/expenses`, expense)).statusCode).toBe(201);
    expect((await app.inject({ method: "PUT", url: `/v1/pools/${poolId}/expenses/${expenseId}/receipt`, headers: jade.auth, payload: { data: JPEG } })).statusCode).toBe(200);
    expect((await app.inject({ method: "PUT", url: "/v1/me/photo", headers: jade.auth, payload: { data: JPEG } })).statusCode).toBe(200);
    await db.query("insert into repayments (id, pool_id, from_id, to_id, amount, currency, created_by, created_at) values ($1, $2, $3, $4, 500, 'EUR', $5, $6)", [
      randomUUID(),
      poolId,
      ines.id,
      malik.id,
      jade.id,
      clock,
    ]);
    await db.query(
      `insert into check_ins (id, user_id, venue_id, at, last_proof_at, verdict, risk, signals, config_version, fix_hash, overturned_by, created_at)
       values ($1, $2, $3, $4, $4, 'accepted', 90, '[]', 1, 'h', $5, $4)`,
      [checkInId, malik.id, venueId, clock, jade.id],
    );
    expect(jpegs()).toHaveLength(2);

    expect((await app.inject({ method: "DELETE", url: "/v1/me", headers: jade.auth })).statusCode).toBe(204);
    expect(await db.query("select 1 from users where id = $1", [jade.id])).toHaveLength(0);
    expect(jpegs()).toEqual([]);

    const venues = (await app.inject({ method: "GET", url: `/v1/crews/${crewId}/venues`, headers: malik.auth })).json() as { venues: { id: string }[] };
    expect(venues.venues.map((v) => v.id)).toEqual([venueId]);
    const pool = await app.inject({ method: "GET", url: `/v1/pools/${poolId}`, headers: malik.auth });
    expect(pool.statusCode).toBe(200);
    const detail = pool.json() as { expenses: Record<string, unknown>[]; repayments: unknown[] };
    expect(detail.expenses).toEqual([expect.objectContaining({ id: expenseId, payerId: malik.id, amount: 2000, receiptUrl: null })]);
    // The app knows this field as a text or nothing, never null.
    expect(detail.expenses[0]).not.toHaveProperty("createdBy");
    expect(detail.repayments).toHaveLength(1);
    expect(await db.query("select verdict, overturned_by from check_ins where id = $1", [checkInId])).toEqual([{ verdict: "accepted", overturned_by: null }]);
  });

  it("keeps my files when the deletion fails", async () => {
    const jade = await signUp("jade");
    await app.inject({ method: "PUT", url: "/v1/me/photo", headers: jade.auth, payload: { data: JPEG } });
    const failing = await buildApp({ ...ctx, db: { ...db, transaction: () => Promise.reject(new Error("connection lost")) } });
    expect((await failing.inject({ method: "DELETE", url: "/v1/me", headers: jade.auth })).statusCode).toBe(500);
    await failing.close();
    expect(jpegs()).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: "/v1/me", headers: jade.auth })).statusCode).toBe(200);
  });
});
