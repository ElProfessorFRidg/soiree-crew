import type { AiProvider } from "./ai";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Sealer } from "./crypto";
import { hashToken } from "./crypto";
import type { AppleAuth } from "./appleAuth";
import type { Db } from "./db";
import type { LiveHub } from "./live";
import type { PushService } from "./notifications/push";
import type { CompatibilityNotice, CompatibilityRules } from "./apiCompatibility";
import { DatabaseFailure } from "./databaseErrors";

export interface Context {
  db: Db;
  sealer: Sealer;
  live: LiveHub;
  /** Injected so tests control time. */
  now: () => number;
  /** Public base URL for invite links, e.g. https://crew.example.com */
  publicUrl: string;
  /** Key for hashing location fixes; derived from DATA_KEY, never stored. */
  hashSecret: string;
  /** Where album photos are kept (N-21). Defaults to ./data/uploads. */
  uploadDir?: string;
  /** Where the APK built on this machine lands (DOWNLOADS_DIR, deploy/android). */
  downloadsDir?: string;
  /** Shown by GET /v1/info: SERVER_NAME, SERVER_DESCRIPTION, PUBLIC_SERVER. */
  serverInfo?: { name: string; description: string; public: boolean };
  /** COM-11: account ids (OPERATOR_IDS, preferred) or usernames (OPERATOR_USERNAMES) of the operators, who check venue claims. */
  operators?: string[];
  /** Optional deployed Git revision, never an environment/configuration dump. */
  serverRevision?: string;
  /** <ai_features>: the language model, when the server is configured for one. */
  ai?: AiProvider | null;
  /** O-38: APNs and FCM senders, when the server is configured for them; the inbox works without. */
  push?: PushService | null;
  /** O-01: "Continue with Apple", when the server checks Apple identity tokens (APPLE_CLIENT_ID). */
  apple?: AppleAuth | null;
  /** Optional per-endpoint changes; unset keeps older released apps working. */
  apiCompatibility?: CompatibilityRules;
  /** Explicit public web-app origin; never inferred from an API or session URL. */
  webAppUrl?: string;
}

/** O-01: whether this server takes Apple identities (an empty APPLE_CLIENT_ID turns it off). */
export const offersApple = (ctx: Context): boolean => Boolean(ctx.apple?.clientIds.length);

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: { message: string; compatibility: CompatibilityNotice },
  ) {
    super(code);
  }
}

export interface AuthedUser {
  id: string;
  username: string;
  displayName: string;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthedUser;
  }
}

/** SEC-07: a session unused this long is gone; the phone signs in again. */
export const SESSION_IDLE_MS = 90 * 24 * 3_600_000;
/** last_seen_at only needs to be roughly right, so it is not written on every request. */
const SEEN_GRANULARITY_MS = 3_600_000;

export async function userFromToken(ctx: Context, token: string | undefined): Promise<AuthedUser | null> {
  if (!token) return null;
  const hash = hashToken(token);
  const rows = await ctx.db.query<{ id: string; username: string; display_name: string; last_seen_at: number }>(
    `select u.id, u.username, u.display_name, s.last_seen_at from sessions s join users u on u.id = s.user_id where s.token_hash = $1`,
    [hash],
  );
  const row = rows[0];
  if (!row) return null;
  const now = ctx.now();
  if (now - row.last_seen_at > SESSION_IDLE_MS) {
    await ctx.db.query("delete from sessions where token_hash = $1", [hash]);
    return null;
  }
  if (now - row.last_seen_at > SEEN_GRANULARITY_MS) await ctx.db.query("update sessions set last_seen_at = $1 where token_hash = $2", [now, hash]);
  return { id: row.id, username: row.username, displayName: row.display_name };
}

/** SEC-07: how long a token ended from elsewhere is told so; after that it is as unknown as any other. */
export const REVOKED_KEPT_MS = 90 * 24 * 3_600_000;

/** Why a token opens nothing: its session was ended from elsewhere, or it is expired or unknown. */
export async function refusalCode(ctx: Context, token: string | undefined): Promise<"session_revoked" | "unauthenticated"> {
  if (!token) return "unauthenticated";
  const revoked = await ctx.db.query("select 1 from revoked_sessions where token_hash = $1 and revoked_at > $2", [hashToken(token), ctx.now() - REVOKED_KEPT_MS]);
  return revoked.length ? "session_revoked" : "unauthenticated";
}

export async function purgeRevokedSessions(ctx: Context): Promise<void> {
  await ctx.db.query("delete from revoked_sessions where revoked_at <= $1", [ctx.now() - REVOKED_KEPT_MS]);
}

export function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

export function requireUser(request: FastifyRequest): AuthedUser {
  if (!request.user) throw new HttpError(401, "unauthenticated");
  return request.user;
}

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof DatabaseFailure) {
    const rawCode = (error.cause as { code?: unknown } | null)?.code;
    const databaseCode = typeof rawCode === "string" && /^[A-Z0-9_]{2,40}$/.test(rawCode) ? rawCode : "unknown";
    reply.log.error({ databaseCode, diagnosticCode: error.diagnosticCode }, "database request failed");
    return reply.header("x-crew-diagnostic-code", error.diagnosticCode).status(503).send({ error: "database_unavailable" });
  }
  if (error instanceof HttpError) return reply.status(error.status).send({ error: error.code, ...error.details });
  // Fastify's own refusals (empty or oversized body, bad JSON) keep their 4xx instead of turning into a 500.
  const status = (error as { statusCode?: number }).statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) return reply.status(status).send({ error: status === 413 ? "too_large" : "invalid" });
  // A malformed id in a path reaches Postgres as an invalid uuid: for the caller it is simply not found.
  if ((error as { code?: string }).code === "22P02") return reply.status(404).send({ error: "not_found" });
  // Never leak internals (SEC-01): stack traces stay in the server log.
  reply.log.error(error);
  return reply.status(500).send({ error: "internal" });
}

/** How long after the end someone from outside the crew can still add to the night and settle it. */
const NIGHT_AFTER_MS = 7 * 24 * 3_600_000;

/** A night that began without a crew is seen by the people who were there, never by who joined its crew later. */
export const SEES_NIGHT = (p: string, me: string) => `(not ${p}.without_crew or exists (select 1 from party_members pn where pn.party_id = ${p}.id and pn.user_id = ${me} and pn.response = 'going'))`;

/** SQL: this person takes part in party `p`: in its crew, or a guest who said they are there. */
export const PART_OF_PARTY = (p: string, me: string) => `(${SEES_NIGHT(p, me)} and (exists (select 1 from crew_members pc where pc.crew_id = ${p}.crew_id and pc.user_id = ${me})
  or exists (select 1 from party_members pg where pg.party_id = ${p}.id and pg.user_id = ${me} and pg.guest and pg.response = 'going')))`;

/**
 * Of these people, the ones `me` may act with. Someone of the crew: the crew, and the people of that
 * night, if they may see it. A guest: only the people who were there, that night and the week after.
 */
export async function belongingTo(ctx: Context, me: string, crewId: string, partyId: string | null | undefined, userIds: string[]): Promise<Set<string>> {
  const inCrew = (await ctx.db.query("select 1 from crew_members where crew_id = $1 and user_id = $2", [crewId, me])).length > 0;
  const rows = await ctx.db.query<{ user_id: string }>(
    `select user_id from crew_members where $4 and crew_id = $1 and user_id = any($3::uuid[])
     union select g.user_id from party_members g join parties p on p.id = g.party_id
       where p.id = $2 and p.crew_id = $1 and g.response = 'going' and g.user_id = any($3::uuid[])
         and ($4 and ${SEES_NIGHT("p", "$5")} or (coalesce(p.closed_at, p.ends_at) >= $6 and exists (select 1 from party_members mine where mine.party_id = p.id and mine.user_id = $5 and mine.response = 'going')))`,
    [crewId, partyId ?? null, userIds, inCrew, me, ctx.now() - NIGHT_AFTER_MS],
  );
  return new Set(rows.map((r) => r.user_id));
}

/** A photo, a quote, an expense, something to bring: a guest adds it while the night is recent, its crew any time. */
export async function assertNightTakes(ctx: Context, partyId: string, userId: string): Promise<void> {
  const rows = await ctx.db.query(
    `select 1 from parties p where p.id = $1 and (coalesce(p.closed_at, p.ends_at) >= $3 or exists (select 1 from crew_members c where c.crew_id = p.crew_id and c.user_id = $2))`,
    [partyId, userId, ctx.now() - NIGHT_AFTER_MS],
  );
  if (!rows.length) throw new HttpError(409, "party_closed");
}

/** Members of a crew the caller belongs to; throws 404 otherwise, so ids of other crews leak nothing. */
export async function assertCrewMember(ctx: Context, crewId: string, userId: string): Promise<{ role: string }> {
  const rows = await ctx.db.query<{ role: string }>("select role from crew_members where crew_id = $1 and user_id = $2", [crewId, userId]);
  if (!rows[0]) throw new HttpError(404, "not_found");
  return rows[0];
}

/** The same, for what only makes sense in a real crew: the row behind a party without one has no invites and no listing. */
export async function assertSavedCrew(ctx: Context, crewId: string, userId: string): Promise<{ role: string }> {
  const member = await assertCrewMember(ctx, crewId, userId);
  if (!(await ctx.db.query("select 1 from crews where id = $1 and saved", [crewId])).length) throw new HttpError(404, "not_found");
  return member;
}
