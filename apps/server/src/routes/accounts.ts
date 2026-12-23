import { unlink } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { bearer, offersApple, requireUser, HttpError, type Context } from "../context";
import { DUMMY_PASSWORD_HASH, hashPassword, needsRehash, hashToken, newCode, newId, newToken, verifyPassword } from "../crypto";
import { notifyNewDevice } from "../notifications/producers";
import { RateLimiter, TokenBucket } from "../ratelimit";
import { backupPath } from "./chat";
import { photoPath, signedPhotoUrl } from "./photos";
import { receiptPath } from "./money";
import { ageOn, assertOldEnough, birthDateSchema } from "../age";
import { accountSchema, passwordSchema } from "../schemas";
import { exportToCsv } from "../csv";
import { verifyAppleToken } from "../appleAuth";
import { canInspectServer } from "../diagnostics";

const TRANSFER_TTL_MS = 10 * 60_000;
/** N-17: the kinds of personal data that can be erased one by one. */
const DATA_CATEGORIES = ["drinks", "water", "customDrinks", "checkIns", "nightStatuses", "reviews", "photos", "receipts", "recapReactions"] as const;

async function createSession(ctx: Context, userId: string, deviceLabel: string): Promise<string> {
  const token = newToken();
  const now = ctx.now();
  await ctx.db.query(
    "insert into sessions (token_hash, user_id, device_label, created_at, last_seen_at) values ($1, $2, $3, $4, $4)",
    [hashToken(token), userId, deviceLabel, now],
  );
  return token;
}

/**
 * SEC-07: ends sessions from another phone. Their tokens are remembered as revoked (see refusalCode)
 * and their live channels close at once.
 */
async function revokeSessions(ctx: Context, userId: string, which: "left(token_hash, 16) = $3" | "token_hash <> $3", value: string): Promise<void> {
  const ended = await ctx.db.query<{ token_hash: string }>(
    `with ended as (delete from sessions where user_id = $1 and ${which} returning token_hash)
     insert into revoked_sessions (token_hash, revoked_at) select token_hash, $2 from ended returning token_hash`,
    [userId, ctx.now(), value],
  );
  ctx.live.revoke(userId, new Set(ended.map((s) => s.token_hash)));
}

/** Files cannot be rolled back: they go only once the rows that name them are gone for good. */
async function removeFiles(paths: readonly string[]): Promise<void> {
  for (const path of paths) await unlink(path).catch(() => undefined);
}

export function accountRoutes(app: FastifyInstance, ctx: Context): void {
  // SEC-07: sign-up and sign-in are rate-limited per address. A transfer code has
  // 10 characters, so guessing one at 10 tries per 10 minutes goes nowhere.
  const signUps = new TokenBucket(30, 3, ctx.now);
  const claims = new RateLimiter(10, 10 * 60_000, ctx.now);
  const usernameChecks = new RateLimiter(120, 60_000, ctx.now);
  // O-01: per address and per login, so spreading guesses over many addresses does not help either.
  const passwordTries = new RateLimiter(10, 10 * 60_000, ctx.now);
  const passwordNetwork = new TokenBucket(60, 6, ctx.now);
  // Per login and address, so a stranger cannot lock the owner out; per login overall, looser, so
  // spreading guesses over many addresses still gets nowhere.
  const loginTries = new RateLimiter(5, 10 * 60_000, ctx.now);
  const loginTriesAnywhere = new RateLimiter(100, 10 * 60_000, ctx.now);

  const saveCredentials = async (userId: string, email: string | null, password: string) => {
    if (email) {
      const owner = await ctx.db.query<{ user_id: string }>("select user_id from credentials where email_lookup = $1", [ctx.sealer.lookup(email)]);
      if (owner[0] && owner[0].user_id !== userId) throw new HttpError(409, "email_taken");
    }
    await ctx.db.query(
      `insert into credentials (user_id, email_lookup, email_sealed, password_hash, updated_at) values ($1, $2, $3, $4, $5)
       on conflict (user_id) do update set email_lookup = excluded.email_lookup, email_sealed = excluded.email_sealed,
         password_hash = excluded.password_hash, updated_at = excluded.updated_at`,
      [userId, email ? ctx.sealer.lookup(email) : null, email ? ctx.sealer.seal(email) : null, await hashPassword(password), ctx.now()],
    );
  };

  app.post("/v1/accounts", async (request, reply) => {
    signUps.check(request.ip);
    const input = accountSchema.parse(request.body);
    assertOldEnough(input.birthDate, ctx.now());
    const taken = await ctx.db.query("select 1 from users where username = $1", [input.username]);
    if (taken.length) throw new HttpError(409, "username_taken");
    if (input.email) {
      const emailTaken = await ctx.db.query("select 1 from credentials where email_lookup = $1", [ctx.sealer.lookup(input.email)]);
      if (emailTaken.length) throw new HttpError(409, "email_taken");
    }
    const id = newId();
    await ctx.db.query("insert into users (id, username, display_name, created_at, birth_date) values ($1, $2, $3, $4, $5)", [
      id,
      input.username,
      input.displayName,
      ctx.now(),
      input.birthDate,
    ]);
    if (input.email && input.password) await saveCredentials(id, input.email, input.password);
    const token = await createSession(ctx, id, input.deviceLabel ?? "");
    return reply.status(201).send({ user: { id, username: input.username, displayName: input.displayName }, token });
  });

  const appleIdentity = async (body: unknown) => {
    if (!ctx.apple || !offersApple(ctx)) throw new HttpError(404, "apple_off");
    const input = z.object({ identityToken: z.string().min(20).max(4000), nonce: z.string().min(8).max(200) }).parse(body);
    return verifyAppleToken(ctx.apple, input.identityToken, input.nonce, ctx.now());
  };
  const appleTries = new RateLimiter(20, 10 * 60_000, ctx.now);

  /** O-01: opens the account an Apple identity was made with. Unknown identity: 404, the phone then asks for a username. */
  app.post("/v1/sessions/apple", async (request, reply) => {
    appleTries.check(request.ip);
    const identity = await appleIdentity(request.body);
    const deviceLabel = z.object({ deviceLabel: z.string().max(60).optional() }).parse(request.body).deviceLabel ?? "";
    const rows = await ctx.db.query<{ id: string; username: string; display_name: string }>(
      "select u.id, u.username, u.display_name from apple_identities a join users u on u.id = a.user_id where a.sub = $1",
      [identity.sub],
    );
    const user = rows[0];
    if (!user) throw new HttpError(404, "apple_unknown");
    const token = await createSession(ctx, user.id, deviceLabel);
    ctx.live.notify([user.id], { type: "security.newDevice" });
    await notifyNewDevice(ctx, user.id);
    return reply.status(201).send({ user: { id: user.id, username: user.username, displayName: user.display_name }, token });
  });

  /** O-01: makes an account from an Apple identity: the username is asked, the date of birth is checked before anything is stored. */
  app.post("/v1/accounts/apple", async (request, reply) => {
    signUps.check(request.ip);
    const identity = await appleIdentity(request.body);
    const input = z
      .object({ username: accountSchema.shape.username, displayName: accountSchema.shape.displayName, deviceLabel: z.string().max(60).optional(), birthDate: birthDateSchema })
      .parse(request.body);
    assertOldEnough(input.birthDate, ctx.now());
    if ((await ctx.db.query("select 1 from apple_identities where sub = $1", [identity.sub])).length) throw new HttpError(409, "apple_taken");
    if ((await ctx.db.query("select 1 from users where username = $1", [input.username])).length) throw new HttpError(409, "username_taken");
    const id = newId();
    await ctx.db.transaction(async (tx) => {
      await tx.query("insert into users (id, username, display_name, created_at, birth_date) values ($1, $2, $3, $4, $5)", [id, input.username, input.displayName, ctx.now(), input.birthDate]);
      await tx.query("insert into apple_identities (sub, user_id, created_at) values ($1, $2, $3)", [identity.sub, id, ctx.now()]);
    });
    const token = await createSession(ctx, id, input.deviceLabel ?? "");
    return reply.status(201).send({ user: { id, username: input.username, displayName: input.displayName }, token });
  });

  /** O-01: sign in with an email or a username and a password. Same answer for an unknown login and a wrong password. */
  app.post("/v1/sessions/password", async (request, reply) => {
    passwordNetwork.check(request.ip);
    const input = z
      .object({ login: z.string().trim().toLowerCase().min(3).max(254), password: z.string().min(1).max(200), deviceLabel: z.string().max(60).optional() })
      .parse(request.body);
    loginTries.check(`${input.login}|${request.ip}`);
    loginTriesAnywhere.check(input.login);
    const rows = await ctx.db.query<{ id: string; username: string; display_name: string; password_hash: string }>(
      `select u.id, u.username, u.display_name, c.password_hash from credentials c join users u on u.id = c.user_id
       where c.email_lookup = $1 or u.username = $2`,
      [ctx.sealer.lookup(input.login), input.login],
    );
    const user = rows[0];
    const ok = await verifyPassword(input.password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (!user || !ok) throw new HttpError(401, "credentials_invalid");
    // A hash made with older, cheaper parameters is redone now that the password is at hand.
    if (needsRehash(user.password_hash)) await ctx.db.query("update credentials set password_hash = $2 where user_id = $1", [user.id, await hashPassword(input.password)]);
    const token = await createSession(ctx, user.id, input.deviceLabel ?? "");
    ctx.live.notify([user.id], { type: "security.newDevice" });
    await notifyNewDevice(ctx, user.id);
    return reply.status(201).send({ user: { id: user.id, username: user.username, displayName: user.display_name }, token });
  });

  /** The ways back into this account. An Apple identity is one only while this server takes them. */
  const credentialsOf = async (userId: string) => {
    const row = (await ctx.db.query<{ email_sealed: string | null }>("select email_sealed from credentials where user_id = $1", [userId]))[0];
    const apple = await ctx.db.query("select 1 from apple_identities where user_id = $1", [userId]);
    return { hasPassword: Boolean(row), email: row?.email_sealed ? ctx.sealer.open<string>(row.email_sealed) : null, apple: offersApple(ctx) && apple.length > 0 };
  };
  app.get("/v1/me/credentials", async (request) => credentialsOf(requireUser(request).id));

  /** O-01: add or change the email and password. Changing them needs the current password. */
  app.put("/v1/me/credentials", async (request) => {
    const user = requireUser(request);
    const input = z
      .object({
        email: z.string().trim().toLowerCase().pipe(z.email().max(254)).nullable(),
        password: passwordSchema,
        currentPassword: z.string().max(200).optional(),
      })
      .parse(request.body);
    passwordTries.check(`me:${user.id}`);
    const existing = (await ctx.db.query<{ password_hash: string }>("select password_hash from credentials where user_id = $1", [user.id]))[0];
    if (existing && !(await verifyPassword(input.currentPassword ?? "", existing.password_hash))) throw new HttpError(403, "credentials_invalid");
    await saveCredentials(user.id, input.email, input.password);
    // A new password signs every other device out: whoever knew the old one loses access.
    if (existing) await revokeSessions(ctx, user.id, "token_hash <> $3", hashToken(bearer(request) ?? ""));
    return credentialsOf(user.id);
  });

  /** O-04: the age, never the date: the date stays on the server. */
  app.get("/v1/me", async (request) => {
    const user = requireUser(request);
    const row = (await ctx.db.query<{ birth_date: string | null }>("select birth_date from users where id = $1", [user.id]))[0];
    const photo = (await ctx.db.query<{ id: string; shown: boolean }>("select id, shown from profile_photos where user_id = $1", [user.id]))[0];
    return { user, age: row?.birth_date ? ageOn(row.birth_date, ctx.now()) : null, photoUrl: photo ? signedPhotoUrl(ctx, photo.id) : null, photoShown: photo?.shown ?? false, capabilities: { serverDiagnostics: canInspectServer(ctx, user) } };
  });

  /** O-02: the date of birth, set once. Under the minimum age is refused here too; the date is stored, only the age comes back. */
  app.put("/v1/me/birth-date", async (request) => {
    const user = requireUser(request);
    const input = z.object({ birthDate: birthDateSchema }).parse(request.body);
    const age = assertOldEnough(input.birthDate, ctx.now());
    // Set once, for an account that has none; afterwards it can only be read back as an age.
    const set = await ctx.db.query("update users set birth_date = $2 where id = $1 and birth_date is null returning id", [user.id, input.birthDate]);
    if (!set.length) {
      const stored = (await ctx.db.query<{ birth_date: string }>("select birth_date from users where id = $1", [user.id]))[0]?.birth_date;
      if (stored !== input.birthDate) throw new HttpError(409, "birth_date_set");
    }
    return { age };
  });

  /** O-01: is this username free? Checked live while typing, so it is rate-limited per address. */
  app.get<{ Params: { name: string } }>("/v1/usernames/:name/available", async (request) => {
    usernameChecks.check(request.ip);
    const name = accountSchema.shape.username.parse(request.params.name);
    const taken = await ctx.db.query("select 1 from users where username = $1", [name]);
    return { available: taken.length === 0 };
  });

  app.patch("/v1/me", async (request) => {
    const user = requireUser(request);
    const input = z.object({ displayName: z.string().trim().min(1).max(40) }).parse(request.body);
    await ctx.db.query("update users set display_name = $1 where id = $2", [input.displayName, user.id]);
    return { user: { ...user, displayName: input.displayName } };
  });

  /** One-time code shown on the first phone to sign in on another one. */
  app.post("/v1/sessions/transfer-code", async (request) => {
    const user = requireUser(request);
    const code = newCode();
    const expiresAt = ctx.now() + TRANSFER_TTL_MS;
    await ctx.db.query("delete from transfer_codes where user_id = $1", [user.id]);
    await ctx.db.query("insert into transfer_codes (code_hash, user_id, expires_at) values ($1, $2, $3)", [hashToken(code), user.id, expiresAt]);
    return { code, expiresAt };
  });

  app.post("/v1/sessions/claim", async (request, reply) => {
    claims.check(request.ip);
    const input = z.object({ code: z.string().trim().toUpperCase().length(10), deviceLabel: z.string().max(60).optional() }).parse(request.body);
    const rows = await ctx.db.query<{ user_id: string; expires_at: number }>(
      "delete from transfer_codes where code_hash = $1 returning user_id, expires_at",
      [hashToken(input.code)],
    );
    const row = rows[0];
    if (!row || row.expires_at < ctx.now()) throw new HttpError(400, "code_invalid");
    const users = await ctx.db.query<{ id: string; username: string; display_name: string }>(
      "select id, username, display_name from users where id = $1",
      [row.user_id],
    );
    const user = users[0]!;
    const token = await createSession(ctx, user.id, input.deviceLabel ?? "");
    // SEC-07: the phones already signed in hear about the new one.
    ctx.live.notify([user.id], { type: "security.newDevice" });
    await notifyNewDevice(ctx, user.id);
    return reply.status(201).send({ user: { id: user.id, username: user.username, displayName: user.display_name }, token });
  });

  app.get("/v1/sessions", async (request) => {
    const user = requireUser(request);
    const rows = await ctx.db.query<{ token_hash: string; device_label: string; created_at: number; last_seen_at: number }>(
      "select token_hash, device_label, created_at, last_seen_at from sessions where user_id = $1 order by last_seen_at desc",
      [user.id],
    );
    const current = hashToken(bearer(request) ?? "");
    // The hash prefix identifies a session for sign-out without exposing the token.
    return {
      sessions: rows.map((r) => ({
        id: r.token_hash.slice(0, 16),
        deviceLabel: r.device_label,
        createdAt: r.created_at,
        lastSeenAt: r.last_seen_at,
        current: r.token_hash === current,
      })),
    };
  });

  /** Signing out ends the session on the server too, not only on the phone. */
  app.delete("/v1/sessions/current", async (request, reply) => {
    requireUser(request);
    await ctx.db.query("delete from sessions where token_hash = $1", [hashToken(bearer(request) ?? "")]);
    return reply.status(204).send();
  });

  /**
   * N-17, SEC-08: everything the server holds about me, decrypted, in one JSON
   * document. Other people's data only appears where it is part of mine (a crew name, a payer).
   */
  app.get<{ Querystring: { format?: string } }>("/v1/me/export", async (request) => {
    const user = requireUser(request);
    const format = z.enum(["json", "csv"]).default("json").parse(request.query.format);
    const one = async <T>(sql: string) => (await ctx.db.query<T>(sql, [user.id]))[0];
    const all = <T>(sql: string) => ctx.db.query<T>(sql, [user.id]);
    const open = <T>(sealed: string | null | undefined): T | null => (sealed ? ctx.sealer.open<T>(sealed) : null);

    const account = await one<{ id: string; username: string; display_name: string; created_at: number; health_withdrawn_at: number | null }>(
      "select id, username, display_name, created_at, health_withdrawn_at from users where id = $1",
    );
    const preferences = await one<{ data: string }>("select data from user_preferences where user_id = $1");
    const profile = await one<{ sealed: string }>("select sealed from body_profiles where user_id = $1");
    const payment = await one<{ sealed: string }>("select sealed from payment_details where user_id = $1");
    const drinks = await all<{ id: string; party_id: string | null; kind: string; preset_id: string; sealed: string; consumed_at: number; logged_at: number; verified: boolean; deleted_at: number | null }>(
      "select id, party_id, kind, preset_id, sealed, consumed_at, logged_at, verified, deleted_at from drinks where user_id = $1 order by consumed_at",
    );
    const water = await all("select id, party_id, at, deleted_at from water where user_id = $1 and at > 0 order by at");
    const customDrinks = await all<{ id: string; data: string; deleted_at: number | null }>("select id, data, deleted_at from custom_drinks where user_id = $1");
    const crews = await all("select c.id, c.name, m.role, m.nickname, m.joined_at, m.leaderboard_opt_out, m.territory_opt_out from crew_members m join crews c on c.id = m.crew_id where m.user_id = $1");
    const parties = await all(
      "select p.id, p.name, p.starts_at, p.ends_at, p.closed_at, m.response, m.designated_driver, m.home_safe_at from party_members m join parties p on p.id = m.party_id where m.user_id = $1 order by p.starts_at",
    );
    const checkIns = await all(
      "select c.id, v.name as venue, c.at, c.ended_at, c.verdict, c.private from check_ins c join venues v on v.id = c.venue_id where c.user_id = $1 order by c.at",
    );
    const statuses = await all("select night, status, from_minute, to_minute, place from night_statuses where user_id = $1 order by night");
    const sos = await all("select id, crew_id, party_id, created_at, resolved_at from sos_alerts where user_id = $1 order by created_at");
    const expenses = await all(
      "select id, pool_id, payer_id, amount, currency, rate, pool_amount, description, split, party_id, venue_id, receipt_id, created_at, deleted_at from expenses where payer_id = $1 or created_by = $1 order by created_at",
    );
    const repayments = await all("select id, pool_id, from_id, to_id, amount, currency, created_at from repayments where from_id = $1 or to_id = $1 order by created_at");
    const reactions = await all("select party_id, to_id, emoji, at from recap_reactions where from_id = $1");
    const sessions = await all("select device_label, created_at, last_seen_at from sessions where user_id = $1");
    const credentials = await one<{ email_sealed: string | null; updated_at: number }>("select email_sealed, updated_at from credentials where user_id = $1");
    const publicProfile = await one<{ bio: string; country: string; audiences: string; hidden_venues: string }>(
      "select bio, country, audiences, hidden_venues from profiles where user_id = $1",
    );
    const friendships = await all("select user_a, user_b, requested_by, status, at from friendships where user_a = $1 or user_b = $1");
    const blocks = await all("select blocked, at from blocks where blocker = $1");
    const games = await all(
      `select r.id, r.crew_id, r.party_id, r.game_id, r.played_at, gm.penalties, (r.winner_id = $1) as won from game_result_members gm
       join game_results r on r.id = gm.result_id where gm.user_id = $1 order by r.played_at`,
    );

    const missions = await all(
      "select r.party_id, r.started_at, r.ended_at, p.hits, p.out_at, (r.winner_id = $1) as won from mission_players p join mission_rounds r on r.id = p.round_id where p.user_id = $1 order by p.joined_at",
    );
    const bets = await all(
      `select b.party_id, b.question, b.stake, b.created_at, (b.created_by = $1) as mine, b.outcome, b.settled_at, k.side as picked from party_bets b
       left join party_bet_picks k on k.bet_id = b.id and k.user_id = $1 where b.created_by = $1 or k.user_id = $1 order by b.created_at`,
    );
    const partyStops = await all("select id, party_id, name, at, created_at from party_stops where created_by = $1 order by at");
    const reviews = await all("select r.id, v.name as venue, r.ratings, r.text, r.audience, r.visited_at, r.created_at, r.updated_at from place_reviews r join venues v on v.id = r.venue_id where r.user_id = $1 order by r.created_at");
    const photos = await all("select id, party_id, width, height, bytes, created_at from photos where user_id = $1 order by created_at");
    const profilePhoto = (await all("select id, bytes, updated_at, shown from profile_photos where user_id = $1"))[0] ?? null;

    const data = {
      exportedAt: ctx.now(),
      account: account ? { ...account, email: open<string>(credentials?.email_sealed), passwordSetAt: credentials?.updated_at ?? null } : account,
      preferences: preferences ? JSON.parse(preferences.data) : null,
      bodyProfile: open(profile?.sealed),
      paymentDetails: open(payment?.sealed),
      // Erased drinks (consent withdrawn) are empty tombstones: there is nothing left to export.
      drinks: drinks.filter((d) => d.sealed !== "").map(({ sealed, ...d }) => ({ ...d, ...open<Record<string, unknown>>(sealed) })),
      water,
      customDrinks: customDrinks.map((d) => ({ id: d.id, deletedAt: d.deleted_at, ...JSON.parse(d.data) })),
      crews,
      parties,
      checkIns,
      nightStatuses: statuses,
      sosAlerts: sos,
      expenses,
      repayments,
      recapReactions: reactions,
      sessions,
      profile: publicProfile
        ? { bio: publicProfile.bio, country: publicProfile.country, audiences: JSON.parse(publicProfile.audiences), hiddenVenues: JSON.parse(publicProfile.hidden_venues) }
        : null,
      friendships,
      blocks,
      games,
      missions,
      bets,
      partyStops,
      reviews,
      photos,
      profilePhoto,
    };
    // N-17: the same records as one CSV file, a `category` column first (see csv.ts).
    return format === "csv" ? { csv: exportToCsv(data) } : data;
  });

  /**
   * N-17: erasing one kind of my data and keeping the rest. Drinks and water leave tombstones, as
   * when consent is withdrawn, so my other phones drop them on their next sync. Expenses are not
   * offered: they are shared with the pool and erasing them would change what others owe.
   */
  app.delete<{ Params: { category: string } }>("/v1/me/data/:category", async (request, reply) => {
    const user = requireUser(request);
    const category = z.enum(DATA_CATEGORIES).parse(request.params.category);
    const now = ctx.now();
    const files: string[] = [];
    await ctx.db.transaction(async (tx) => {
      switch (category) {
        case "drinks":
          await tx.query("delete from drink_confirmations where drink_id in (select id from drinks where user_id = $1)", [user.id]);
          await tx.query(
            "update drinks set kind = 'erased', preset_id = 'erased', sealed = '', consumed_at = 0, logged_at = 0, verified = false, deleted_at = $2, deleted_by = null, updated_at = $2 where user_id = $1",
            [user.id, now],
          );
          break;
        case "water":
          await tx.query("update water set at = 0, deleted_at = $2, deleted_by = null, updated_at = $2 where user_id = $1", [user.id, now]);
          break;
        case "customDrinks":
          await tx.query("update custom_drinks set data = '{}', deleted_at = $2, deleted_by = null, updated_at = $2 where user_id = $1", [user.id, now]);
          break;
        case "checkIns":
          await tx.query("delete from check_ins where user_id = $1", [user.id]);
          break;
        case "nightStatuses":
          await tx.query("delete from night_statuses where user_id = $1", [user.id]);
          break;
        case "reviews":
          for (const p of await tx.query<{ id: string }>("select id from review_photos where user_id = $1", [user.id])) files.push(photoPath(ctx, p.id));
          await tx.query("delete from place_reviews where user_id = $1", [user.id]);
          break;
        case "photos":
          for (const p of await tx.query<{ id: string }>("delete from photos where user_id = $1 returning id", [user.id])) files.push(photoPath(ctx, p.id));
          break;
        case "receipts":
          for (const e of await tx.query<{ receipt_id: string }>("select receipt_id from expenses where created_by = $1 and receipt_id is not null", [user.id])) {
            files.push(receiptPath(ctx, e.receipt_id));
          }
          await tx.query("update expenses set receipt_id = null where created_by = $1", [user.id]);
          break;
        case "recapReactions":
          await tx.query("delete from recap_reactions where from_id = $1", [user.id]);
          break;
      }
    });
    await removeFiles(files);
    if (category === "drinks" || category === "water" || category === "customDrinks") ctx.live.notify([user.id], { type: "sync", reason: "own_write" });
    return reply.status(204).send();
  });

  app.delete<{ Params: { id: string } }>("/v1/sessions/:id", async (request, reply) => {
    const user = requireUser(request);
    await revokeSessions(ctx, user.id, "left(token_hash, 16) = $3", request.params.id);
    return reply.status(204).send();
  });

  /**
   * SEC-08: withdrawing the health-data consent. The body profile goes; drinks and water stay only
   * as empty tombstones (no content, no times) so the other phones drop them on their next sync. The
   * time of the withdrawal stays: nothing older is taken back from a phone that was away.
   */
  app.delete("/v1/me/health", async (request, reply) => {
    const user = requireUser(request);
    const now = ctx.now();
    await ctx.db.transaction(async (tx) => {
      // First: a write under way on this account ends before what it wrote is erased.
      await tx.query("update users set health_withdrawn_at = $2 where id = $1", [user.id, now]);
      await tx.query("delete from body_profiles where user_id = $1", [user.id]);
      await tx.query("delete from drink_confirmations where drink_id in (select id from drinks where user_id = $1)", [user.id]);
      await tx.query(
        "update drinks set kind = 'erased', preset_id = 'erased', sealed = '', consumed_at = 0, logged_at = 0, verified = false, deleted_at = $2, deleted_by = null, updated_at = $2 where user_id = $1",
        [user.id, now],
      );
      await tx.query("update water set at = 0, deleted_at = $2, deleted_by = null, updated_at = $2 where user_id = $1", [user.id, now]);
    });
    ctx.live.notify([user.id], { type: "sync", reason: "own_write" });
    return reply.status(204).send();
  });

  /**
   * O-07: erases everything about the account. Crews it created stay for the others, and so do the
   * venues, pools and shared expenses it added there, without an author.
   */
  app.delete("/v1/me", async (request, reply) => {
    const user = requireUser(request);
    const files = [backupPath(ctx, user.id)];
    await ctx.db.transaction(async (tx) => {
      const photos = await tx.query<{ id: string }>(
        "select id from photos where user_id = $1 union all select id from review_photos where user_id = $1 union all select id from profile_photos where user_id = $1",
        [user.id],
      );
      const receipts = await tx.query<{ receipt_id: string }>("select receipt_id from expenses where (created_by = $1 or payer_id = $1) and receipt_id is not null", [user.id]);
      files.push(...photos.map((p) => photoPath(ctx, p.id)), ...receipts.map((e) => receiptPath(ctx, e.receipt_id)));
      await tx.query("update expenses set receipt_id = null where created_by = $1", [user.id]);
      // Crews and parties nobody else is in go with the account; the others get a new owner.
      await tx.query(
        "delete from crews where created_by = $1 and not exists (select 1 from crew_members m where m.crew_id = crews.id and m.user_id <> $1)",
        [user.id],
      );
      await tx.query(
        "update crews set created_by = (select m.user_id from crew_members m where m.crew_id = crews.id and m.user_id <> $1 order by m.joined_at limit 1) where created_by = $1",
        [user.id],
      );
      await tx.query(
        "delete from parties where created_by = $1 and not exists (select 1 from party_members m where m.party_id = parties.id and m.user_id <> $1)",
        [user.id],
      );
      await tx.query(
        "update parties set created_by = (select m.user_id from party_members m where m.party_id = parties.id and m.user_id <> $1 limit 1) where created_by = $1",
        [user.id],
      );
      await tx.query("delete from crew_invites where created_by = $1", [user.id]);
      await tx.query("delete from users where id = $1", [user.id]);
    });
    await removeFiles(files);
    return reply.status(204).send();
  });
}
