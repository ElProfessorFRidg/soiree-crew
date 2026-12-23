import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { amountDue, balances, convertAmount, inPoolCurrency, isSettled, parseRate, settle, shares, SplitError, type Expense, type Split } from "@crew/money";
import { eveningsOf } from "@crew/units";
import { assertCrewMember, assertNightTakes, belongingTo, HttpError, PART_OF_PARTY, requireUser, type Context } from "../context";
import { newId } from "../crypto";
import type { Db } from "../db";
import { personalClock } from "../habits";
import { RateLimiter } from "../ratelimit";
import { seenAlive } from "../partyLife";
import { dropFromRound, presentAt, rotationFor } from "../rounds";
import { nightOf, offsetMinutes } from "../time";
import { photoDir } from "./photos";
import { checkOvertakes, notifyRound } from "../notifications/producers";

const uuid = z.string().uuid();
const currency = z.string().regex(/^[A-Z]{3}$/);
/** Converted amounts stay inside a Postgres integer, like typed ones (O-70 large amounts). */
const MAX_POOL_AMOUNT = 1_000_000_000;
const RECEIPT_MAX_BYTES = 4 * 1024 * 1024;
const RECEIPT_LINK_TTL_MS = 60 * 60_000;

export const receiptPath = (ctx: Context, id: string) => join(photoDir(ctx), `receipt-${id}.jpg`);
/** Its own scope, so a party-photo link can never open a receipt and the other way round. */
const receiptSignature = (ctx: Context, id: string, exp: number) => createHmac("sha256", ctx.hashSecret).update(`receipt:${id}:${exp}`).digest("base64url");

const splitSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("equal"), members: z.array(uuid).min(1) }),
  z.object({ kind: z.literal("shares"), shares: z.record(uuid, z.number().positive().max(1000)) }),
  z.object({ kind: z.literal("amounts"), amounts: z.record(uuid, z.number().int().nonnegative()) }),
  z.object({ kind: z.literal("percent"), percent: z.record(uuid, z.number().min(0).max(100)) }),
]);

interface ExpenseRow {
  id: string;
  payer_id: string;
  amount: number;
  currency: string;
  description: string;
  split: string;
  created_at: number;
  /** Null once the person who added it deleted their account (O-07). */
  created_by: string | null;
  rate: string | null;
  pool_amount: number | null;
  party_id: string | null;
  party_name: string | null;
  party_kind: "party" | "trip" | null;
  venue_id: string | null;
  venue_name: string | null;
  receipt_id: string | null;
}

/**
 * A pool, for one of its own members. Being in the crew is not enough: the pool shows its members'
 * payment details (N-19, red team AC-10). Someone who left the crew still opens it, to settle.
 */
async function poolForMember(ctx: Context, poolId: string, userId: string) {
  const rows = await ctx.db.query<{ id: string; crew_id: string; party_id: string | null; name: string; currency: string; created_by: string | null; in_crew: boolean; as_guest: boolean }>(
    `select p.id, p.crew_id, p.party_id, p.name, p.currency, p.created_by,
            exists (select 1 from crew_members m where m.crew_id = p.crew_id and m.user_id = $2) as in_crew,
            exists (select 1 from party_members g where g.party_id = p.party_id and g.user_id = $2 and g.guest and g.response = 'going') as as_guest
     from pools p join pool_members pm on pm.pool_id = p.id and pm.user_id = $2
     where p.id = $1`,
    [poolId, userId],
  );
  if (!rows[0]) throw new HttpError(404, "not_found");
  return rows[0];
}

/** What adds to a pool or takes away from it stays with the crew. */
async function poolForCrewMember(ctx: Context, poolId: string, userId: string) {
  const pool = await poolForMember(ctx, poolId, userId);
  if (!pool.in_crew && !pool.as_guest) throw new HttpError(403, "not_in_crew");
  return pool;
}

async function poolState(db: Db, poolId: string) {
  const pool = (await db.query<{ currency: string; created_at: number }>("select currency, created_at from pools where id = $1", [poolId]))[0]!;
  const members = await db.query<{ user_id: string; display_name: string; added_at: number | null; has_left: boolean }>(
    `select pm.user_id, u.display_name, pm.added_at, not exists (select 1 from crew_members m where m.crew_id = p.crew_id and m.user_id = pm.user_id) as has_left
     from pool_members pm join users u on u.id = pm.user_id join pools p on p.id = pm.pool_id where pm.pool_id = $1 order by u.display_name`,
    [poolId],
  );
  const expenseRows = await db.query<ExpenseRow>(
    `select e.id, e.payer_id, e.amount, e.currency, e.description, e.split, e.created_at, e.created_by, e.rate, e.pool_amount,
            e.party_id, p.name as party_name, p.kind as party_kind, e.venue_id, v.name as venue_name, e.receipt_id
     from expenses e left join parties p on p.id = e.party_id left join venues v on v.id = e.venue_id
     where e.pool_id = $1 and e.deleted_at is null order by e.created_at desc`,
    [poolId],
  );
  const repaymentRows = await db.query<{ id: string; from_id: string; to_id: string; amount: number; currency: string; created_at: number }>(
    "select id, from_id, to_id, amount, currency, created_at from repayments where pool_id = $1 order by created_at desc",
    [poolId],
  );
  // N-19: an expense in another currency counts in the pool's, at the rate typed with it. Older
  // expenses without a rate keep their own currency and settle apart, as before.
  const expenses: Expense[] = expenseRows.map((e) =>
    inPoolCurrency({ id: e.id, payerId: e.payer_id, amount: e.amount, currency: e.currency, split: JSON.parse(e.split) as Split }, pool.currency, e.pool_amount),
  );
  const repayments = repaymentRows.map((r) => ({ fromId: r.from_id, toId: r.to_id, amount: r.amount, currency: r.currency }));
  const currencies = [...new Set([pool.currency, ...expenses.map((e) => e.currency)])];
  const perCurrency = currencies.map((c) => {
    const balance = balances(expenses, repayments, c);
    return { currency: c, balance, transfers: settle(balance, c) };
  });
  const lastAt = Math.max(Number(pool.created_at), ...expenseRows.map((e) => Number(e.created_at)), ...repaymentRows.map((r) => Number(r.created_at)));
  return { members, expenseRows, repaymentRows, perCurrency, expenses, lastAt };
}

interface PoolRow {
  id: string;
  name: string;
  currency: string;
  party_id: string | null;
}

/** "Owed to you / you owe" at a glance (O-70): open balances first, then the pools that moved last. */
async function poolSummaries<P extends PoolRow>(ctx: Context, pools: readonly P[], userId: string) {
  const summaries = [];
  for (const pool of pools) {
    const state = await poolState(ctx.db, pool.id);
    const main = state.perCurrency.find((c) => c.currency === pool.currency)!;
    summaries.push({
      row: pool,
      summary: {
        id: pool.id,
        name: pool.name,
        currency: pool.currency,
        partyId: pool.party_id,
        myBalance: amountDue(main.transfers, userId),
        members: state.members.length,
        lastAt: state.lastAt,
      },
    });
  }
  return summaries.sort((a, b) => Number(b.summary.myBalance !== 0) - Number(a.summary.myBalance !== 0) || b.summary.lastAt - a.summary.lastAt);
}

/**
 * N-19: whose IBAN or payment link this person sees. Mine and my crew mates'. Someone who left a crew
 * still sees whom they pay back. Of someone I only shared a night with, once they wrote themselves that
 * they paid something for me: saying that somebody paid for me, or paid me back, opens nothing.
 */
async function payableTo(ctx: Context, pool: { party_id: string | null; in_crew: boolean }, state: Awaited<ReturnType<typeof poolState>>, me: string): Promise<Set<string>> {
  const mates = await ctx.db.query<{ user_id: string }>(
    "select distinct y.user_id from crew_members x join crew_members y on y.crew_id = x.crew_id join crews c on c.id = x.crew_id and c.saved where x.user_id = $1 and y.user_id = any($2::uuid[])",
    [me, state.members.map((m) => m.user_id)],
  );
  // The pots of a crew take no guest: whoever is no longer in it was a crew mate.
  const wasMate = !pool.in_crew && pool.party_id === null;
  const asks = new Set(state.expenseRows.filter((e, i) => e.created_by === e.payer_id && (shares(state.expenses[i]!)[me] ?? 0) > 0).map((e) => e.payer_id));
  const owed = state.perCurrency.flatMap((c) => c.transfers).filter((t) => t.fromId === me && (wasMate || asks.has(t.toId)));
  return new Set([me, ...mates.map((m) => m.user_id), ...owed.map((t) => t.toId)]);
}

/** The ids of a pool's members. */
async function poolMemberIds(ctx: Context, poolId: string): Promise<Set<string>> {
  return new Set((await ctx.db.query<{ user_id: string }>("select user_id from pool_members where pool_id = $1", [poolId])).map((m) => m.user_id));
}

export function moneyRoutes(app: FastifyInstance, ctx: Context): void {
  app.post<{ Params: { id: string } }>("/v1/crews/:id/pools", async (request, reply) => {
    const user = requireUser(request);
    const input = z.object({ id: uuid, name: z.string().trim().min(1).max(60), currency, partyId: uuid.optional(), memberIds: z.array(uuid).min(1).max(50) }).parse(request.body);
    const wanted = [...new Set([...input.memberIds, user.id])];
    const valid = await belongingTo(ctx, user.id, request.params.id, input.partyId, wanted);
    if (!valid.has(user.id)) throw new HttpError(404, "not_found");
    // O-70: the member picker only offers the crew and the people at the party; anyone else is refused, not dropped.
    if (valid.size !== wanted.length) throw new HttpError(400, "not_in_crew");
    // A party's pool takes its rounds and its members, so it belongs to the party's own crew.
    if (input.partyId && !(await ctx.db.query("select 1 from parties where id = $1 and crew_id = $2", [input.partyId, request.params.id])).length) throw new HttpError(400, "not_in_crew");
    const created = await ctx.db.transaction(async (tx) => {
      const inserted = await tx.query(
        "insert into pools (id, crew_id, party_id, name, currency, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing returning id",
        [input.id, request.params.id, input.partyId ?? null, input.name, input.currency, user.id, ctx.now()],
      );
      // An existing id is a replay of my own request (the id is the idempotency key) or a refusal:
      // members are only added by the call that created the pool.
      if (!inserted.length) {
        const existing = await tx.query<{ crew_id: string; created_by: string | null }>("select crew_id, created_by from pools where id = $1", [input.id]);
        return existing[0]?.created_by === user.id && existing[0].crew_id === request.params.id;
      }
      for (const memberId of valid)
        await tx.query("insert into pool_members (pool_id, user_id, added_at, added_by) values ($1, $2, $3, $4) on conflict do nothing", [input.id, memberId, ctx.now(), user.id]);
      return true;
    });
    if (!created) throw new HttpError(409, "exists");
    return reply.status(201).send({ id: input.id });
  });

  /**
   * O-70: anyone in a pool can bring more crew members in later. Existing expenses name who they
   * are split between, so a newcomer owes nothing for what happened before they joined.
   */
  app.post<{ Params: { id: string } }>("/v1/pools/:id/members", async (request) => {
    const user = requireUser(request);
    const pool = await poolForCrewMember(ctx, request.params.id, user.id);
    const input = z.object({ userIds: z.array(uuid).min(1).max(50) }).parse(request.body);
    const wanted = [...new Set(input.userIds)];
    if ((await belongingTo(ctx, user.id, pool.crew_id, pool.party_id, wanted)).size !== wanted.length) throw new HttpError(400, "not_in_crew");
    let added = 0;
    for (const id of wanted) {
      const rows = await ctx.db.query(
        "insert into pool_members (pool_id, user_id, added_at, added_by) values ($1, $2, $3, $4) on conflict do nothing returning user_id",
        [pool.id, id, ctx.now(), user.id],
      );
      added += rows.length;
    }
    if (added) ctx.live.notify(await poolMemberIds(ctx, pool.id), { type: "crew.changed", crewId: pool.crew_id });
    return { added };
  });

  app.get<{ Params: { id: string } }>("/v1/crews/:id/pools", async (request) => {
    const user = requireUser(request);
    const pools = await ctx.db.query<PoolRow>(
      `select p.id, p.name, p.currency, p.party_id from pools p join pool_members m on m.pool_id = p.id and m.user_id = $2
       where p.crew_id = $1 and (exists (select 1 from crew_members c where c.crew_id = $1 and c.user_id = $2)
         or exists (select 1 from party_members g where g.party_id = p.party_id and g.user_id = $2 and g.guest and g.response = 'going'))`,
      [request.params.id, user.id],
    );
    // A guest of one party finds the pool they are in, and nothing else of this crew.
    if (!pools.length) {
      const guest = await ctx.db.query("select 1 from parties p join party_members g on g.party_id = p.id and g.user_id = $2 and g.guest and g.response = 'going' where p.crew_id = $1 limit 1", [request.params.id, user.id]);
      if (!guest.length) await assertCrewMember(ctx, request.params.id, user.id);
    }
    return { pools: (await poolSummaries(ctx, pools, user.id)).map((p) => p.summary), former: await formerPools(user.id, request.params.id) };
  });

  /** The pools of crews I left, while my balance there is open: leaving a crew settles nothing (O-70). */
  async function formerPools(userId: string, listed: string | null = null) {
    const pools = await ctx.db.query<PoolRow & { crew_name: string }>(
      // A night without a crew has a name, its hidden group does not.
      `select p.id, p.name, p.currency, p.party_id, case when c.saved then c.name else coalesce(n.name, p.name) end as crew_name from pools p
       join pool_members pm on pm.pool_id = p.id and pm.user_id = $1 join crews c on c.id = p.crew_id left join parties n on n.id = p.party_id
       where p.crew_id is distinct from $2::uuid and not exists (select 1 from crew_members m where m.crew_id = p.crew_id and m.user_id = $1)`,
      [userId, listed],
    );
    const open = (await poolSummaries(ctx, pools, userId)).filter((p) => p.summary.myBalance !== 0);
    return open.map((p) => ({ ...p.summary, crewName: p.row.crew_name }));
  }

  /** For someone with no crew left to read them from. */
  app.get("/v1/me/former-pools", async (request) => ({ former: await formerPools(requireUser(request).id) }));

  app.get<{ Params: { id: string } }>("/v1/pools/:id", async (request) => {
    const user = requireUser(request);
    const pool = await poolForMember(ctx, request.params.id, user.id);
    const state = await poolState(ctx.db, pool.id);
    const details = await ctx.db.query<{ user_id: string; sealed: string }>(
      "select user_id, sealed from payment_details where user_id = any($1::uuid[])",
      [state.members.map((m) => m.user_id)],
    );
    const exp = ctx.now() + RECEIPT_LINK_TTL_MS;
    const shown = await payableTo(ctx, pool, state, user.id);
    return {
      pool: { id: pool.id, crewId: pool.crew_id, name: pool.name, currency: pool.currency, partyId: pool.party_id },
      members: state.members.map((m) => {
        const sealed = shown.has(m.user_id) ? details.find((d) => d.user_id === m.user_id)?.sealed : undefined;
        return { userId: m.user_id, name: m.display_name, addedAt: m.added_at, payment: sealed ? ctx.sealer.open<{ iban?: string; link?: string }>(sealed) : null, ...(m.has_left ? { left: true } : {}) };
      }),
      expenses: state.expenseRows.map((e) => ({
        id: e.id,
        payerId: e.payer_id,
        amount: e.amount,
        currency: e.currency,
        // N-19: shown in both currencies; null when the expense is already in the pool's.
        poolAmount: e.pool_amount,
        rate: e.rate,
        description: e.description,
        split: JSON.parse(e.split),
        at: e.created_at,
        ...(e.created_by ? { createdBy: e.created_by } : {}),
        party: e.party_id ? { id: e.party_id, name: e.party_name ?? "", kind: e.party_kind ?? "party" } : null,
        venue: e.venue_id ? { id: e.venue_id, name: e.venue_name ?? "" } : null,
        // Only pool members reach this route, so only they ever get a working link.
        receiptUrl: e.receipt_id ? `${ctx.publicUrl}/v1/receipts/${e.receipt_id}?exp=${exp}&sig=${receiptSignature(ctx, e.receipt_id, exp)}` : null,
      })),
      repayments: state.repaymentRows.map((r) => ({ id: r.id, fromId: r.from_id, toId: r.to_id, amount: r.amount, currency: r.currency, at: r.created_at })),
      settlement: state.perCurrency,
    };
  });

  app.post<{ Params: { id: string } }>("/v1/pools/:id/expenses", async (request, reply) => {
    const user = requireUser(request);
    const pool = await poolForCrewMember(ctx, request.params.id, user.id);
    if (pool.party_id) await assertNightTakes(ctx, pool.party_id, user.id);
    const input = z
      .object({
        id: uuid,
        payerId: uuid,
        amount: z.number().int().positive().max(100_000_000),
        currency,
        description: z.string().trim().min(1).max(80),
        split: splitSchema,
        // N-19: "1 unit of the expense currency = rate units of the pool currency", typed by the person.
        rate: z.string().trim().min(1).max(20).optional(),
        partyId: uuid.optional(),
        venueId: uuid.optional(),
      })
      .parse(request.body);
    const members = await poolMemberIds(ctx, pool.id);
    const involved = input.split.kind === "equal" ? input.split.members : Object.keys(input.split.kind === "shares" ? input.split.shares : input.split.kind === "amounts" ? input.split.amounts : input.split.percent);
    if (!members.has(input.payerId) || involved.some((id) => !members.has(id))) throw new HttpError(400, "not_in_pool");
    try {
      shares({ id: input.id, payerId: input.payerId, amount: input.amount, currency: input.currency, split: input.split as Split });
    } catch (error) {
      if (error instanceof SplitError) throw new HttpError(400, error.message);
      throw error;
    }
    // N-19: the server converts, from the typed rate only: no exchange-rate service is called.
    let rate: string | null = null;
    let poolAmount: number | null = null;
    if (input.currency !== pool.currency) {
      rate = input.rate === undefined ? null : parseRate(input.rate);
      if (rate === null) throw new HttpError(400, "rate_required");
      poolAmount = convertAmount(input.amount, rate);
      if (poolAmount <= 0) throw new HttpError(400, "invalid_amount");
      if (poolAmount > MAX_POOL_AMOUNT) throw new HttpError(400, "too_large");
    }
    // N-19: a party or a trip, and a venue, of this pool's crew only.
    if (input.partyId && !(await ctx.db.query("select 1 from parties where id = $1 and crew_id = $2", [input.partyId, pool.crew_id])).length) throw new HttpError(400, "not_in_crew");
    if (input.venueId && !(await ctx.db.query("select 1 from venues where id = $1 and crew_id = $2", [input.venueId, pool.crew_id])).length) throw new HttpError(400, "not_in_crew");
    await ctx.db.query(
      `insert into expenses (id, pool_id, payer_id, amount, currency, description, split, created_by, created_at, rate, pool_amount, party_id, venue_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) on conflict (id) do nothing`,
      [
        input.id,
        pool.id,
        input.payerId,
        input.amount,
        input.currency,
        input.description,
        JSON.stringify({ ...input.split, turns: true }),
        user.id,
        ctx.now(),
        rate,
        poolAmount,
        input.partyId ?? pool.party_id ?? null,
        input.venueId ?? null,
      ],
    );
    ctx.live.notify(members, { type: "crew.changed", crewId: pool.crew_id });
    // A new expense is what leaves people owing: the repayment reminder hooks in here.
    // push: pool.reminder
    return reply.status(201).send({ id: input.id });
  });

  /** N-19: the receipt of an expense, a JPEG re-encoded by the phone (no location left in it). */
  const receiptUploads = new RateLimiter(100, 24 * 3_600_000, ctx.now);
  app.put<{ Params: { id: string; expenseId: string } }>("/v1/pools/:id/expenses/:expenseId/receipt", { bodyLimit: 8 * 1024 * 1024 }, async (request) => {
    const user = requireUser(request);
    const pool = await poolForCrewMember(ctx, request.params.id, user.id);
    receiptUploads.check(user.id);
    const input = z.object({ data: z.string().min(100).max(7_000_000) }).parse(request.body);
    const expense = (
      await ctx.db.query<{ receipt_id: string | null }>(
        "select receipt_id from expenses where id = $1 and pool_id = $2 and deleted_at is null and (created_by = $3 or payer_id = $3)",
        [uuid.parse(request.params.expenseId), pool.id, user.id],
      )
    )[0];
    if (!expense) throw new HttpError(404, "not_found");
    const bytes = Buffer.from(input.data, "base64");
    if (!(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) throw new HttpError(400, "not_jpeg");
    if (bytes.length > RECEIPT_MAX_BYTES) throw new HttpError(413, "too_large");
    const receiptId = newId();
    await writeFile(receiptPath(ctx, receiptId), bytes);
    await ctx.db.query("update expenses set receipt_id = $2 where id = $1", [request.params.expenseId, receiptId]);
    if (expense.receipt_id) await unlink(receiptPath(ctx, expense.receipt_id)).catch(() => undefined);
    ctx.live.notify(await poolMemberIds(ctx, pool.id), { type: "crew.changed", crewId: pool.crew_id });
    return { receiptId };
  });

  /** Public route: the signature, handed to pool members only, is the access check. */
  app.get<{ Params: { id: string }; Querystring: { exp?: string; sig?: string } }>("/v1/receipts/:id", async (request, reply) => {
    const id = uuid.parse(request.params.id);
    const exp = Number(request.query.exp);
    const sig = request.query.sig ?? "";
    const expected = receiptSignature(ctx, id, exp);
    const valid = Number.isFinite(exp) && exp > ctx.now() && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!valid) throw new HttpError(404, "not_found");
    if (!(await ctx.db.query("select 1 from expenses where receipt_id = $1", [id])).length) throw new HttpError(404, "not_found");
    const file = await readFile(receiptPath(ctx, id)).catch(() => null);
    if (!file) throw new HttpError(404, "not_found");
    return reply.header("content-type", "image/jpeg").header("cache-control", "private, max-age=3600").send(file);
  });

  /**
   * N-20: what tonight cost me so far, for the personal budget alert: my share of every expense of
   * the party's pools or tied to the party, per currency (the pool's, after conversion). A trip
   * lasts days: only its expenses of the current evening count.
   */
  app.get<{ Params: { id: string } }>("/v1/parties/:id/spend", async (request) => {
    const user = requireUser(request);
    const party = (
      await ctx.db.query<{ id: string; kind: string }>(`select p.id, p.kind from parties p where p.id = $1 and ${PART_OF_PARTY("p", "$2")}`, [request.params.id, user.id])
    )[0];
    if (!party) throw new HttpError(404, "not_found");
    const pools = await ctx.db.query<{ id: string; party_id: string | null }>(
      `select distinct p.id, p.party_id from pools p join pool_members pm on pm.pool_id = p.id and pm.user_id = $2
       where p.party_id = $1 or exists (select 1 from expenses e where e.pool_id = p.id and e.party_id = $1 and e.deleted_at is null)`,
      [party.id, user.id],
    );
    const mine: { at: number; currency: string; amount: number }[] = [];
    for (const pool of pools) {
      const state = await poolState(ctx.db, pool.id);
      for (const [i, expense] of state.expenses.entries()) {
        const row = state.expenseRows[i]!;
        // A pool opened for the party counts whole; another pool only for what was tied to tonight.
        if (pool.party_id !== party.id && row.party_id !== party.id) continue;
        const amount = shares(expense)[user.id] ?? 0;
        if (amount) mine.push({ at: Number(row.created_at), currency: expense.currency, amount });
      }
    }
    const clock = await personalClock(ctx, user.id);
    const evening = eveningsOf(
      mine.map((e) => e.at),
      {
        keyOf: (at) => nightOf(at, clock.timeZone, clock.dayBoundaryHour),
        hourOf: (at) => new Date(at + offsetMinutes(at, clock.timeZone) * 60_000).getUTCHours(),
      },
    );
    const tonight = evening(ctx.now());
    const totals = new Map<string, number>();
    for (const e of mine) if (party.kind !== "trip" || evening(e.at) === tonight) totals.set(e.currency, (totals.get(e.currency) ?? 0) + e.amount);
    return { spent: [...totals.entries()].map(([c, amount]) => ({ currency: c, amount })) };
  });

  app.delete<{ Params: { id: string; expenseId: string } }>("/v1/pools/:id/expenses/:expenseId", async (request, reply) => {
    const user = requireUser(request);
    const pool = await poolForCrewMember(ctx, request.params.id, user.id);
    const rows = await ctx.db.query(
      "update expenses set deleted_at = $3 where id = $1 and pool_id = $2 and (created_by = $4 or payer_id = $4) and deleted_at is null returning id",
      [request.params.expenseId, pool.id, ctx.now(), user.id],
    );
    if (!rows.length) throw new HttpError(404, "not_found");
    return reply.status(204).send();
  });

  /**
   * Marks a repayment as made (O-70): either side can record it, and when both do, only one counts.
   * What is owed is read again under a lock on the pool, so the second tap never turns the debt around.
   */
  app.post<{ Params: { id: string } }>("/v1/pools/:id/repayments", async (request, reply) => {
    const user = requireUser(request);
    const pool = await poolForMember(ctx, request.params.id, user.id);
    const input = z.object({ id: uuid, fromId: uuid, toId: uuid, amount: z.number().int().positive(), currency }).parse(request.body);
    if (input.fromId !== user.id && input.toId !== user.id) throw new HttpError(403, "forbidden");
    const refusal = await ctx.db.transaction(async (tx) => {
      await tx.query("select 1 from pools where id = $1 for update", [pool.id]);
      // The answer to the first try was lost: this is the same repayment.
      if ((await tx.query("select 1 from repayments where id = $1", [input.id])).length) return null;
      const state = await poolState(tx, pool.id);
      const balance = state.perCurrency.find((c) => c.currency === input.currency)?.balance ?? {};
      const open = Math.min(-(balance[input.fromId] ?? 0), balance[input.toId] ?? 0);
      if (input.amount > open && !isSettled(input.amount - open, input.currency)) {
        const noted = state.repaymentRows.some((r) => r.from_id === input.fromId && r.to_id === input.toId && r.amount === input.amount && r.currency === input.currency);
        return noted ? "already_settled" : "balance_changed";
      }
      await tx.query("insert into repayments (id, pool_id, from_id, to_id, amount, currency, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)", [
        input.id,
        pool.id,
        input.fromId,
        input.toId,
        input.amount,
        input.currency,
        user.id,
        ctx.now(),
      ]);
      return null;
    });
    if (refusal) throw new HttpError(409, refusal);
    ctx.live.notify(await poolMemberIds(ctx, pool.id), { type: "crew.changed", crewId: pool.crew_id });
    return reply.status(201).send({ id: input.id });
  });

  /** O-70: a repayment marked by mistake, cancelled by the person who gave or the one who got it. */
  app.delete<{ Params: { id: string; repaymentId: string } }>("/v1/pools/:id/repayments/:repaymentId", async (request, reply) => {
    const user = requireUser(request);
    const pool = await poolForMember(ctx, request.params.id, user.id);
    const rows = await ctx.db.query("delete from repayments where id = $1 and pool_id = $2 and (from_id = $3 or to_id = $3) returning id", [
      uuid.parse(request.params.repaymentId),
      pool.id,
      user.id,
    ]);
    if (!rows.length) throw new HttpError(404, "not_found");
    ctx.live.notify(await poolMemberIds(ctx, pool.id), { type: "crew.changed", crewId: pool.crew_id });
    return reply.status(204).send();
  });

  /** N-19 payment shortcuts: my IBAN or payment link, sealed, shown to my pools only. */
  app.put("/v1/me/payment", async (request) => {
    const user = requireUser(request);
    const input = z.object({ iban: z.string().trim().max(40).optional(), link: z.string().trim().url().max(200).refine((value) => value.startsWith("https://"), "https only").optional() }).parse(request.body);
    await ctx.db.query(
      "insert into payment_details (user_id, sealed, updated_at) values ($1, $2, $3) on conflict (user_id) do update set sealed = $2, updated_at = $3",
      [user.id, ctx.sealer.seal(input), ctx.now()],
    );
    return { ok: true };
  });

  /** N-18: the open pool a party's rounds go to, always one of the party's own crew. */
  const partyPool = async (partyId: string, crewId: string) =>
    (await ctx.db.query<{ id: string; currency: string }>("select id, currency from pools where party_id = $1 and crew_id = $2 and closed_at is null limit 1", [partyId, crewId]))[0];

  /** Each member's share of a round, read from its expense so it is the figure the pool counts. */
  const roundShares = (r: { payer_id: string; amount: number; currency: string; expense_id: string | null; split: string | null }): Record<string, number> =>
    r.expense_id && r.split ? shares({ id: r.expense_id, payerId: r.payer_id, amount: r.amount, currency: r.currency, split: JSON.parse(r.split) as Split }) : {};

  /**
   * N-18: tonight's rounds, who is there, and the fair rotation computed here from the crew's
   * rounds. The phone only shows it: it never sends a rotation back. A guest of the party is told
   * about their rounds, so they can open them too.
   */
  app.get<{ Params: { id: string } }>("/v1/parties/:id/rounds", async (request) => {
    const user = requireUser(request);
    const party = (
      await ctx.db.query<{ crew_id: string }>(`select p.crew_id from parties p where p.id = $1 and ${PART_OF_PARTY("p", "$2")}`, [
        request.params.id,
        user.id,
      ])
    )[0];
    if (!party) throw new HttpError(404, "not_found");
    const rounds = await ctx.db.query<{ id: string; payer_id: string; amount: number; currency: string; member_ids: string; created_at: number; expense_id: string | null; split: string | null }>(
      `select r.id, r.payer_id, r.amount, r.currency, r.member_ids, r.created_at, e.id as expense_id, e.split
       from rounds r left join expenses e on e.id = r.expense_id and e.deleted_at is null where r.party_id = $1 order by r.created_at desc`,
      [request.params.id],
    );
    const myDrinks = await ctx.db.query<{ round_id: string; kind: string; preset_id: string; sealed: string }>(
      "select d.round_id, d.kind, d.preset_id, d.sealed from drinks d join rounds r on r.id = d.round_id where r.party_id = $1 and d.user_id = $2 and d.deleted_at is null",
      [request.params.id, user.id],
    );
    const drinkOf = (roundId: string) => {
      const drink = myDrinks.find((d) => d.round_id === roundId);
      if (!drink) return null;
      const { volumeMl, abv, name } = ctx.sealer.open<{ volumeMl: number; abv: number; name: string | null }>(drink.sealed);
      return { presetId: drink.preset_id, kind: drink.kind, volumeMl, abv, name };
    };
    const present = await presentAt(ctx.db, request.params.id);
    const rotation = await rotationFor(ctx.db, party.crew_id, request.params.id, present);
    // The round's expense lands in this pool, so its amount has to be in the pool's currency.
    const pool = await partyPool(request.params.id, party.crew_id);
    const confirmed = rounds.length
      ? await ctx.db.query<{ round_id: string; user_id: string }>("select round_id, user_id from round_replies where round_id = any($1::uuid[]) and reply = 'ok'", [
          rounds.map((r) => r.id),
        ])
      : [];
    return {
      rounds: rounds.map((r) => ({
        id: r.id,
        payerId: r.payer_id,
        amount: r.amount,
        currency: r.currency,
        memberIds: JSON.parse(r.member_ids) as string[],
        confirmedIds: confirmed.filter((c) => c.round_id === r.id).map((c) => c.user_id),
        at: r.created_at,
        // Mine only: what I owe for it, and the drink it added to my night.
        share: roundShares(r)[user.id] ?? null,
        drink: drinkOf(r.id),
      })),
      present: present.map((p) => ({ userId: p.user_id, name: p.display_name, seen: p.seen, driver: p.driver })),
      nextPayerId: rotation.order[0] ?? null,
      rotation: rotation.order,
      standings: rotation.standings,
      pool: pool ? { id: pool.id, currency: pool.currency } : null,
    };
  });

  /**
   * N-18: what a logged round did, worked out here so the phone explains the server's numbers:
   * drinks added, the total in the pool, each member's share and who pays the next one.
   */
  async function roundSummary(roundId: string, crewId: string, partyId: string) {
    const round = (
      await ctx.db.query<{ amount: number; currency: string; payer_id: string; member_ids: string; expense_id: string | null; split: string | null }>(
        `select r.amount, r.currency, r.payer_id, r.member_ids, e.id as expense_id, e.split
         from rounds r left join expenses e on e.id = r.expense_id and e.deleted_at is null where r.id = $1`,
        [roundId],
      )
    )[0];
    const present = await presentAt(ctx.db, partyId);
    const rotation = await rotationFor(ctx.db, crewId, partyId, present);
    if (!round) return { id: roundId, drinksAdded: 0, amount: 0, currency: null, shares: {}, nextPayerId: rotation.order[0] ?? null };
    const memberIds = JSON.parse(round.member_ids) as string[];
    return {
      id: roundId,
      drinksAdded: memberIds.length,
      amount: round.expense_id ? round.amount : 0,
      currency: round.currency,
      shares: roundShares(round),
      nextPayerId: rotation.order[0] ?? null,
    };
  }

  /** A round adds a drink to other people's nights: a burst of them is refused, not queued. */
  const roundLogs = new RateLimiter(20, 3_600_000, ctx.now);

  /**
   * N-18: one tap logs a drink for every member of the round AND the expense in the party pool.
   * Everyone in it must be at the party right now. Drinks created for others are theirs: they see
   * them in their history, they stay unverified for leaderboards (AC-07), and dropping one, here or
   * from the history, also drops that person's share of the expense.
   */
  app.post<{ Params: { id: string } }>("/v1/parties/:id/rounds", async (request, reply) => {
    const user = requireUser(request);
    const input = z
      .object({
        id: uuid,
        payerId: uuid,
        memberIds: z.array(uuid).min(1).max(30),
        drink: z.object({ presetId: z.string().min(1).max(80), kind: z.string().min(1).max(30), volumeMl: z.number().positive().max(3000), abv: z.number().min(0).max(1), name: z.string().max(40).optional() }),
        amount: z.number().int().nonnegative().max(10_000_000),
        currency,
        /** Already in the payer's language: the server never writes user-facing copy. */
        description: z.string().trim().min(1).max(80).optional(),
      })
      .parse(request.body);
    const memberIds = [...new Set(input.memberIds)];
    const party = (
      await ctx.db.query<{ crew_id: string; name: string; closed_at: number | null }>(
        "select p.crew_id, p.name, p.closed_at from parties p join party_members m on m.party_id = p.id and m.user_id = $2 and m.response = 'going' where p.id = $1",
        [request.params.id, user.id],
      )
    )[0];
    if (!party) throw new HttpError(404, "not_found");
    // A retry of a round already logged gets the same answer, whatever changed since.
    if ((await ctx.db.query("select 1 from rounds where id = $1", [input.id])).length) {
      return reply.status(200).send(await roundSummary(input.id, party.crew_id, request.params.id));
    }
    if (party.closed_at !== null) throw new HttpError(400, "party_closed");
    const going = new Set(
      (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [request.params.id])).map((m) => m.user_id),
    );
    // Only people still out tonight: someone home safe does not get a drink added to their night.
    const present = new Set((await presentAt(ctx.db, request.params.id)).map((p) => p.user_id));
    if (!present.has(input.payerId) || memberIds.some((m) => !present.has(m))) throw new HttpError(400, "not_in_party");
    const pool = await partyPool(request.params.id, party.crew_id);
    if (input.amount > 0 && pool && pool.currency !== input.currency) throw new HttpError(400, "currency_mismatch");
    roundLogs.check(user.id);

    const now = ctx.now();
    await ctx.db.transaction(async (tx) => {
      let expenseId: string | null = null;
      if (input.amount > 0) {
        let poolId = pool?.id;
        if (!poolId) {
          poolId = newId();
          await tx.query("insert into pools (id, crew_id, party_id, name, currency, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7)", [
            poolId,
            party.crew_id,
            request.params.id,
            party.name || (input.description ?? input.drink.kind),
            input.currency,
            user.id,
            now,
          ]);
        }
        for (const memberId of going) await tx.query("insert into pool_members (pool_id, user_id) values ($1, $2) on conflict do nothing", [poolId, memberId]);
        expenseId = newId();
        // The split is the server's: equal between the people who got a drink, never sent by the phone.
        await tx.query(
          `insert into expenses (id, pool_id, payer_id, amount, currency, description, split, created_by, created_at, party_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            expenseId,
            poolId,
            input.payerId,
            input.amount,
            input.currency,
            input.description ?? input.drink.name ?? input.drink.kind,
            JSON.stringify({ kind: "equal", members: memberIds, turns: true }),
            user.id,
            now,
            request.params.id,
          ],
        );
      }
      await tx.query("insert into rounds (id, party_id, payer_id, amount, currency, member_ids, expense_id, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)", [
        input.id,
        request.params.id,
        input.payerId,
        input.amount,
        input.currency,
        JSON.stringify(memberIds),
        expenseId,
        now,
      ]);
      for (const memberId of memberIds) {
        const sealed = ctx.sealer.seal({ volumeMl: input.drink.volumeMl, abv: input.drink.abv, withFood: false, name: input.drink.name ?? null });
        await tx.query(
          `insert into drinks (id, user_id, party_id, kind, preset_id, sealed, consumed_at, logged_at, updated_at, round_id, alcoholic) values ($1, $2, $3, $4, $5, $6, $7, $7, $7, $8, $9)`,
          [newId(), memberId, request.params.id, input.drink.kind, input.drink.presetId, sealed, now, input.id, input.drink.abv > 0],
        );
        await tx.query("update party_members m set last_activity_at = $3 from parties p where p.id = m.party_id and p.ends_at >= $3 and m.party_id = $1 and m.user_id = $2", [
          request.params.id,
          memberId,
          now,
        ]);
      }
    });
    // N-29: whoever holds the phone is fine; the people they poured for may be asleep in a corner.
    await seenAlive(ctx, user.id);
    ctx.live.notify(going, { type: "party.changed", partyId: request.params.id });
    ctx.live.notify(going, { type: "sync", reason: "own_write" });
    if (input.amount > 0) ctx.live.notify(going, { type: "crew.changed", crewId: party.crew_id });
    const summary = await roundSummary(input.id, party.crew_id, request.params.id);
    await notifyRound(ctx, request.params.id, input.id, memberIds, user.id, { payerId: input.payerId, shares: summary.shares, currency: input.currency });
    await checkOvertakes(ctx, request.params.id);
    return reply.status(201).send(summary);
  });

  /**
   * N-18: "not for me". A member of a round who did not have that drink drops it in one tap: the
   * drink leaves their night and their share leaves the expense. Open after the party too, since
   * people notice the next morning.
   */
  app.post<{ Params: { id: string } }>("/v1/rounds/:id/leave", async (request) => {
    const user = requireUser(request);
    uuid.parse(request.params.id);
    const round = (
      await ctx.db.query<{ party_id: string; crew_id: string }>(
        "select r.party_id, p.crew_id from rounds r join parties p on p.id = r.party_id join party_members m on m.party_id = r.party_id and m.user_id = $2 where r.id = $1",
        [request.params.id, user.id],
      )
    )[0];
    if (!round) {
      // Already dropped (a retry, or the round went with its last member): same answer.
      if ((await ctx.db.query("select 1 from drinks where round_id = $1 and user_id = $2 and deleted_at is not null", [request.params.id, user.id])).length) return { ok: true };
      throw new HttpError(404, "not_found");
    }
    const now = ctx.now();
    const dropped = await ctx.db.transaction((tx) => dropFromRound(tx, request.params.id, user.id, now));
    if (!dropped) {
      if ((await ctx.db.query("select 1 from drinks where round_id = $1 and user_id = $2 and deleted_at is not null", [request.params.id, user.id])).length) return { ok: true };
      throw new HttpError(404, "not_found");
    }
    const going = (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [round.party_id])).map((m) => m.user_id);
    ctx.live.notify(going, { type: "party.changed", partyId: round.party_id });
    ctx.live.notify([user.id], { type: "sync", reason: "own_write" });
    if (dropped.poolId) ctx.live.notify(going, { type: "crew.changed", crewId: round.crew_id });
    return { ok: true };
  });

  /**
   * QOL-03: a member answers a round, from its notification or the app. "ok" confirms it. "notMe"
   * takes them out: their drink from the round is removed (the phone drops it on the next sync) and
   * the expense is split among the others; what was paid stays what was paid. Answering twice
   * the same way changes nothing; a drink taken out does not come back with a later "ok".
   */
  app.post<{ Params: { id: string; roundId: string } }>("/v1/parties/:id/rounds/:roundId/reply", async (request) => {
    const user = requireUser(request);
    uuid.parse(request.params.id);
    uuid.parse(request.params.roundId);
    const { reply } = z.object({ reply: z.enum(["ok", "notMe"]) }).parse(request.body);
    const round = (
      await ctx.db.query<{ member_ids: string; payer_id: string }>("select member_ids, payer_id from rounds where id = $1 and party_id = $2", [
        request.params.roundId,
        request.params.id,
      ])
    )[0];
    if (!round) throw new HttpError(404, "not_found");
    const previous = (
      await ctx.db.query<{ reply: string }>("select reply from round_replies where round_id = $1 and user_id = $2", [request.params.roundId, user.id])
    )[0]?.reply;
    if (previous === "not_me") {
      if (reply === "notMe") return { ok: true };
      throw new HttpError(409, "conflict");
    }
    const members = JSON.parse(round.member_ids) as string[];
    // Someone who paid without drinking is told too, and has nothing to be taken out of.
    if (!members.includes(user.id) && !(reply === "ok" && round.payer_id === user.id)) throw new HttpError(404, "not_found");
    const now = ctx.now();

    if (reply === "ok") {
      await ctx.db.query("insert into round_replies (round_id, user_id, reply, at) values ($1, $2, 'ok', $3) on conflict (round_id, user_id) do nothing", [
        request.params.roundId,
        user.id,
        now,
      ]);
      return { ok: true };
    }

    await ctx.db.transaction(async (tx) => {
      const dropped = await dropFromRound(tx, request.params.roundId, user.id, now);
      // The round is gone with its last member, and its replies with it.
      if (dropped && (await tx.query("select 1 from rounds where id = $1", [request.params.roundId])).length) {
        await tx.query(
          "insert into round_replies (round_id, user_id, reply, at) values ($1, $2, 'not_me', $3) on conflict (round_id, user_id) do update set reply = 'not_me', at = $3",
          [request.params.roundId, user.id, now],
        );
      }
    });
    const going = (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [request.params.id])).map(
      (m) => m.user_id,
    );
    ctx.live.notify(going, { type: "party.changed", partyId: request.params.id });
    ctx.live.notify([user.id], { type: "sync", reason: "own_write" });
    return { ok: true };
  });
}
