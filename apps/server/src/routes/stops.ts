import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HttpError, requireUser, type Context } from "../context";
import { notifyMoveOn } from "../notifications/producers";
import { assertPublishable } from "../posting";
import { loadPartyForMember } from "./parties";

const HOUR_MS = 3_600_000;
const MAX_STOPS = 12;
/** "We're moving" said twice in a row is one message. */
const MOVE_AGAIN_MS = 10 * 60_000;

const name = z.string().trim().min(1).max(60);
const at = z.number().int();

interface StopRow {
  id: string;
  party_id: string;
  created_by: string | null;
  name: string;
  at: number;
  moved_at: number | null;
}

/** N-43: the plan of a party, in order. Read with the live dashboard. */
export async function stopsOf(ctx: Context, partyId: string) {
  const rows = await ctx.db.query<StopRow>("select id, party_id, created_by, name, at, moved_at from party_stops where party_id = $1 order by at, created_at", [partyId]);
  return rows.map((s) => ({ id: s.id, createdBy: s.created_by, name: s.name, at: s.at, movedAt: s.moved_at }));
}

export function stopRoutes(app: FastifyInstance, ctx: Context): void {
  const going = async (partyId: string) => (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [partyId])).map((m) => m.user_id);
  /** Everyone asked to the party sees the plan, not only those who said yes: it may be what decides them. */
  const tell = async (partyId: string) => {
    const asked = await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response <> 'declined'", [partyId]);
    ctx.live.notify(asked.map((m) => m.user_id), { type: "party.changed", partyId });
  };
  const assertDuring = (party: { starts_at: number; ends_at: number }, when: number) => {
    // The first stop is often a little before the party, the last one well after it.
    if (when < party.starts_at - HOUR_MS || when > party.ends_at + 6 * HOUR_MS) throw new HttpError(400, "invalid_dates");
  };

  app.get<{ Params: { id: string } }>("/v1/parties/:id/stops", async (request) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    return { stops: await stopsOf(ctx, party.id) };
  });

  app.post<{ Params: { id: string } }>("/v1/parties/:id/stops", async (request, reply) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, request.params.id, user.id);
    const input = z.object({ id: z.string().uuid(), name, at }).parse(request.body);
    if (party.closed_at !== null) throw new HttpError(409, "party_closed");
    if (!(await going(party.id)).includes(user.id)) throw new HttpError(403, "not_going");
    assertDuring(party, input.at);
    await assertPublishable(ctx, user.id, [input.name]);
    const count = (await ctx.db.query<{ n: number }>("select count(*)::int as n from party_stops where party_id = $1", [party.id]))[0]!.n;
    if (count >= MAX_STOPS) throw new HttpError(409, "full");
    await ctx.db.query("insert into party_stops (id, party_id, created_by, name, at, created_at) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing", [
      input.id,
      party.id,
      user.id,
      input.name,
      input.at,
      ctx.now(),
    ]);
    await tell(party.id);
    return reply.status(201).send({ id: input.id });
  });

  app.post<{ Params: { id: string } }>("/v1/stops/:id", async (request) => {
    const user = requireUser(request);
    const input = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("edit"), name: name.optional(), at: at.optional() }),
        z.object({ action: z.literal("move") }),
        z.object({ action: z.literal("stay") }),
        z.object({ action: z.literal("remove") }),
      ])
      .parse(request.body);
    const stop = (await ctx.db.query<StopRow>("select id, party_id, created_by, name, at, moved_at from party_stops where id = $1", [request.params.id]))[0];
    if (!stop) throw new HttpError(404, "not_found");
    const party = await loadPartyForMember(ctx, stop.party_id, user.id);
    if (party.closed_at !== null) throw new HttpError(409, "party_closed");
    const there = await going(party.id);
    if (!there.includes(user.id)) throw new HttpError(403, "not_going");
    const now = ctx.now();
    if (input.action === "edit") {
      if (input.at !== undefined) assertDuring(party, input.at);
      if (input.name !== undefined) await assertPublishable(ctx, user.id, [input.name]);
      await ctx.db.query("update party_stops set name = coalesce($2, name), at = coalesce($3, at) where id = $1", [stop.id, input.name ?? null, input.at ?? null]);
    } else if (input.action === "remove") {
      await ctx.db.query("delete from party_stops where id = $1", [stop.id]);
    } else if (input.action === "stay") {
      await ctx.db.query("update party_stops set moved_at = null, moved_by = null where id = $1", [stop.id]);
    } else {
      const fresh = await ctx.db.query("update party_stops set moved_at = $2, moved_by = $3 where id = $1 and (moved_at is null or moved_at < $4) returning id", [stop.id, now, user.id, now - MOVE_AGAIN_MS]);
      if (fresh.length) await notifyMoveOn(ctx, party, user.id, { id: stop.id, name: stop.name }).catch(() => undefined);
    }
    await tell(party.id);
    return { ok: true };
  });
}
