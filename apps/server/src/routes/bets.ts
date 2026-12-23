import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HttpError, requireUser, type Context } from "../context";
import { assertPublishable } from "../posting";
import { loadPartyForMember } from "./parties";

const MINUTE_MS = 60_000;
/** Enough for a night; past that nobody reads them any more. */
const MAX_OPEN = 20;
/** Two voices settle a bet when nobody on the losing side has said so. */
const VOICES = 2;

const betSchema = z.object({
  id: z.string().uuid(),
  question: z.string().trim().min(1).max(100),
  /** Sips, or a forfeit of the same size (O-89). */
  stake: z.number().int().min(1).max(5),
  /** Null: open until the result. */
  closesInMinutes: z.union([z.literal(15), z.literal(60), z.literal(180)]).nullable(),
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pick"), side: z.boolean() }),
  z.object({ action: z.literal("call"), outcome: z.boolean() }),
  z.object({ action: z.literal("cancel") }),
]);

interface BetRow {
  id: string;
  party_id: string;
  created_by: string | null;
  question: string;
  stake: number;
  created_at: number;
  closes_at: number | null;
  outcome: boolean | null;
  settled_at: number | null;
}

/** The line the party screen shows, read with the live dashboard: bets I can still take. */
export async function betSummary(ctx: Context, party: { id: string; closed_at: number | null }, userId: string) {
  const row = (
    await ctx.db.query<{ open: number; waiting: number }>(
      `select count(*)::int as open,
              count(*) filter (where (b.closes_at is null or b.closes_at > $3) and not exists (select 1 from party_bet_picks k where k.bet_id = b.id and k.user_id = $2))::int as waiting
       from party_bets b where b.party_id = $1 and b.settled_at is null`,
      [party.id, userId, ctx.now()],
    )
  )[0]!;
  // Once the party is over, a bet can still be settled ("home before 3") and no longer be taken.
  return { open: row.open, waiting: party.closed_at === null ? row.waiting : 0 };
}

export function betRoutes(app: FastifyInstance, ctx: Context): void {
  const going = async (partyId: string) => (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [partyId])).map((m) => m.user_id);
  const assertGoing = async (partyId: string, userId: string) => {
    if (!(await going(partyId)).includes(userId)) throw new HttpError(403, "not_going");
  };
  const tell = async (partyId: string) => ctx.live.notify(await going(partyId), { type: "party.changed", partyId });

  app.get<{ Params: { id: string } }>("/v1/parties/:id/bets", async (request) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    const bets = await ctx.db.query<BetRow>("select * from party_bets where party_id = $1 order by (settled_at is not null), created_at desc", [party.id]);
    const ids = bets.map((b) => b.id);
    const picks = ids.length
      ? await ctx.db.query<{ bet_id: string; user_id: string; side: boolean; name: string }>(
          "select k.bet_id, k.user_id, k.side, u.display_name as name from party_bet_picks k join users u on u.id = k.user_id where k.bet_id = any($1::uuid[]) order by k.at",
          [ids],
        )
      : [];
    const calls = ids.length ? await ctx.db.query<{ bet_id: string; user_id: string; outcome: boolean }>("select bet_id, user_id, outcome from party_bet_calls where bet_id = any($1::uuid[])", [ids]) : [];
    return {
      serverTime: ctx.now(),
      bets: bets.map((b) => ({
        id: b.id,
        createdBy: b.created_by,
        question: b.question,
        stake: b.stake,
        createdAt: b.created_at,
        closesAt: b.closes_at,
        outcome: b.outcome,
        settledAt: b.settled_at,
        picks: picks.filter((k) => k.bet_id === b.id).map((k) => ({ userId: k.user_id, name: k.name, side: k.side })),
        calls: { yes: calls.filter((c) => c.bet_id === b.id && c.outcome).length, no: calls.filter((c) => c.bet_id === b.id && !c.outcome).length },
        myCall: calls.find((c) => c.bet_id === b.id && c.user_id === user.id)?.outcome ?? null,
      })),
    };
  });

  app.post<{ Params: { id: string } }>("/v1/parties/:id/bets", async (request, reply) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    const input = betSchema.parse(request.body);
    if (party.closed_at !== null) throw new HttpError(409, "party_closed");
    await assertGoing(party.id, user.id);
    // COM-08: everyone at the party reads it.
    await assertPublishable(ctx, user.id, [input.question]);
    const now = ctx.now();
    const open = (await ctx.db.query<{ n: number }>("select count(*)::int as n from party_bets where party_id = $1 and settled_at is null", [party.id]))[0]!.n;
    if (open >= MAX_OPEN) throw new HttpError(409, "full");
    // Sent again after a lost answer, it is the same bet.
    const made = await ctx.db.query("insert into party_bets (id, party_id, created_by, question, stake, created_at, closes_at) values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing returning id", [
      input.id,
      party.id,
      user.id,
      input.question,
      input.stake,
      now,
      input.closesInMinutes === null ? null : now + input.closesInMinutes * MINUTE_MS,
    ]);
    if (made.length) await tell(party.id);
    return reply.status(201).send({ id: input.id });
  });

  app.post<{ Params: { id: string } }>("/v1/bets/:id", async (request) => {
    const user = requireUser(request);
    const input = actionSchema.parse(request.body);
    const found = (await ctx.db.query<{ party_id: string }>("select party_id from party_bets where id = $1", [request.params.id]))[0];
    if (!found) throw new HttpError(404, "not_found");
    const party = await loadPartyForMember(ctx, found.party_id, user.id);
    await assertGoing(party.id, user.id);
    const now = ctx.now();
    await ctx.db.transaction(async (tx) => {
      const bet = (await tx.query<BetRow>("select * from party_bets where id = $1 for update", [request.params.id]))[0];
      if (!bet) throw new HttpError(404, "not_found");
      if (bet.settled_at !== null) throw new HttpError(409, "bet_settled");
      const picks = await tx.query<{ user_id: string; side: boolean }>("select user_id, side from party_bet_picks where bet_id = $1", [bet.id]);
      if (input.action === "pick") {
        if (party.closed_at !== null || (bet.closes_at !== null && bet.closes_at <= now)) throw new HttpError(409, "bet_closed");
        // Final: nobody changes sides once the wind has turned.
        if (picks.some((k) => k.user_id === user.id && k.side !== input.side)) throw new HttpError(409, "bet_taken");
        await tx.query("insert into party_bet_picks (bet_id, user_id, side, at) values ($1, $2, $3, $4) on conflict do nothing", [bet.id, user.id, input.side, now]);
        return;
      }
      if (input.action === "cancel") {
        if (bet.created_by !== user.id) throw new HttpError(403, "forbidden");
        // Once someone else is in, the author cannot make a losing bet vanish.
        if (picks.some((k) => k.user_id !== user.id)) throw new HttpError(409, "bet_taken");
        await tx.query("delete from party_bets where id = $1", [bet.id]);
        return;
      }
      await tx.query("insert into party_bet_calls (bet_id, user_id, outcome, at) values ($1, $2, $3, $4) on conflict (bet_id, user_id) do update set outcome = $3, at = $4", [bet.id, user.id, input.outcome, now]);
      const admits = picks.some((k) => k.user_id === user.id && k.side !== input.outcome);
      const voices = (await tx.query<{ n: number }>("select count(*)::int as n from party_bet_calls where bet_id = $1 and outcome = $2", [bet.id, input.outcome]))[0]!.n;
      if (admits || voices >= VOICES) await tx.query("update party_bets set outcome = $2, settled_at = $3 where id = $1", [bet.id, input.outcome, now]);
    });
    await tell(party.id);
    return { ok: true };
  });
}
