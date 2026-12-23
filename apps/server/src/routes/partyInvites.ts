import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HttpError, requireUser, type Context } from "../context";
import { newCode } from "../crypto";
import { bringInMyNight } from "../lateDrinks";
import { assertPublishable } from "../posting";
import { RateLimiter } from "../ratelimit";
import { crewSchema } from "../schemas";
import { loadPartyForMember, partyAudience } from "./parties";

const uuid = z.string().uuid();

/** A party with nobody's crew behind it: the row it hangs off was never saved as a crew. */
const isSaved = async (ctx: Context, crewId: string): Promise<boolean> => (await ctx.db.query<{ saved: boolean }>("select saved from crews where id = $1", [crewId]))[0]?.saved ?? true;

/** Scanning the code of a party is saying "I'm there": the person is going, as a guest unless they are in its crew. */
export async function joinPartyByInvite(ctx: Context, invite: { party_id: string; created_by: string }, userId: string): Promise<{ crewId: string; partyId: string }> {
  const now = ctx.now();
  const party = (await ctx.db.query<{ id: string; crew_id: string; created_by: string; closed_at: number | null; ends_at: number }>("select id, crew_id, created_by, closed_at, ends_at from parties where id = $1", [invite.party_id]))[0];
  if (!party) throw new HttpError(404, "not_found");
  if (party.closed_at !== null || party.ends_at < now) throw new HttpError(409, "party_closed");
  // A code is a person bringing someone in: it stops with them.
  const host = await ctx.db.query("select 1 from party_members where party_id = $1 and user_id = $2 and response = 'going'", [party.id, invite.created_by]);
  if (!host.length) throw new HttpError(404, "not_found");
  const blocked = await ctx.db.query("select 1 from blocks where (blocker = any($1::uuid[]) and blocked = $2) or (blocker = $2 and blocked = any($1::uuid[]))", [[party.created_by, invite.created_by], userId]);
  if (blocked.length) throw new HttpError(404, "not_found");
  const came = await ctx.db.query(
    // The last person may be leaving right now: the party goes with them, or on without its crew (handOver.ts).
    `insert into party_members (party_id, user_id, response, guest, invited_by)
     select p.id, $2, 'going', not exists (select 1 from crew_members where crew_id = p.crew_id and user_id = $2), $4
     from parties p where p.id = $1 and exists (select 1 from (select id from crews where id = $3 for key share) c)
     on conflict (party_id, user_id) do update set response = 'going' returning user_id`,
    [party.id, userId, party.crew_id, invite.created_by],
  );
  if (!came.length) throw new HttpError(404, "not_found");
  await ctx.db.query("delete from party_join_requests where party_id = $1 and user_id = $2", [party.id, userId]);
  await bringInMyNight(ctx.db, party.id, userId, now);
  ctx.live.notify(await partyAudience(ctx, party), { type: "party.changed", partyId: party.id });
  return { crewId: party.crew_id, partyId: party.id };
}

export function partyInviteRoutes(app: FastifyInstance, ctx: Context): void {
  const codes = new RateLimiter(30, 60 * 60_000, ctx.now);

  /**
   * The code people scan to join this party. Without a crew anyone going can bring a friend; a crew's
   * party stays in the hands of that crew, as for guests invited by name (COM-05).
   */
  app.post<{ Params: { id: string } }>("/v1/parties/:id/invites", async (request, reply) => {
    const user = requireUser(request);
    codes.check(user.id);
    const party = await loadPartyForMember(ctx, uuid.parse(request.params.id), user.id);
    const now = ctx.now();
    if (party.closed_at !== null || party.ends_at < now) throw new HttpError(409, "party_closed");
    const allowed = await ctx.db.query(
      `select 1 from party_members m where m.party_id = $1 and m.user_id = $2 and m.response = 'going'
         and (exists (select 1 from crew_members c where c.crew_id = $3 and c.user_id = $2) or exists (select 1 from crews k where k.id = $3 and not k.saved))`,
      [party.id, user.id, party.crew_id],
    );
    if (!allowed.length) throw new HttpError(403, "forbidden");
    // The same code all night: the one on my screen keeps working after I open it again.
    const mine = (await ctx.db.query<{ code: string }>("select code from crew_invites where party_id = $1 and created_by = $2 limit 1", [party.id, user.id]))[0];
    const code = mine?.code ?? newCode(8);
    if (!mine) await ctx.db.query("insert into crew_invites (code, crew_id, party_id, created_by, expires_at) values ($1, $2, $3, $4, $5)", [code, party.crew_id, party.id, user.id, party.ends_at]);
    return reply.status(201).send({ code, expiresAt: party.ends_at, url: `${ctx.publicUrl}/i/${code}` });
  });

  /**
   * "Keep this group": the night's host turns the people who were there into a crew. The night comes with
   * it, and everyone is asked first: until they say yes they are not in it.
   */
  app.post<{ Params: { id: string } }>("/v1/parties/:id/keep", async (request, reply) => {
    const user = requireUser(request);
    const party = await loadPartyForMember(ctx, uuid.parse(request.params.id), user.id);
    if (party.created_by !== user.id) throw new HttpError(403, "forbidden");
    const { name } = crewSchema.pick({ name: true }).parse(request.body);
    await assertPublishable(ctx, user.id, [name]);
    if (await isSaved(ctx, party.crew_id)) throw new HttpError(409, "already_kept");
    // Afterwards: whoever comes in later tonight must be asked too.
    if (party.closed_at === null && party.ends_at >= ctx.now()) throw new HttpError(400, "invalid");
    const asked = await ctx.db.transaction(async (tx) => {
      // Two phones at once: only one of them keeps it.
      const kept = await tx.query("update crews set saved = true, name = $2 where id = $1 and not saved returning id", [party.crew_id, name]);
      if (!kept.length) throw new HttpError(409, "already_kept");
      return tx.query<{ user_id: string }>(
        `insert into crew_offers (crew_id, user_id, offered_by, at)
         select $1, m.user_id, $3, $4 from party_members m where m.party_id = $2 and m.user_id <> $3 and m.response = 'going'
           and not exists (select 1 from blocks b where (b.blocker = $3 and b.blocked = m.user_id) or (b.blocker = m.user_id and b.blocked = $3))
         on conflict do nothing returning user_id`,
        [party.crew_id, party.id, user.id, ctx.now()],
      );
    });
    ctx.live.notify([user.id], { type: "crew.changed", crewId: party.crew_id });
    ctx.live.notify(asked.map((a) => a.user_id), { type: "invites.changed" });
    return reply.status(201).send({ crewId: party.crew_id, asked: asked.length });
  });

  /** My answer to "Keep this group". No keeps the night in my history and nothing else. */
  app.post<{ Params: { id: string } }>("/v1/crew-offers/:id", async (request) => {
    const user = requireUser(request);
    const crewId = uuid.parse(request.params.id);
    const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
    const joined = await ctx.db.transaction(async (tx) => {
      // Its last member may be leaving right now: the crew first, as they do, or the two wait for each other.
      if (!(await tx.query("select 1 from crews where id = $1 for key share", [crewId])).length) throw new HttpError(404, "not_found");
      const offer = await tx.query("delete from crew_offers where crew_id = $1 and user_id = $2 returning crew_id", [crewId, user.id]);
      if (!offer.length) throw new HttpError(404, "not_found");
      if (!accept) return false;
      await tx.query("insert into crew_members (crew_id, user_id, role, joined_at) values ($1, $2, 'member', $3) on conflict do nothing", [crewId, user.id, ctx.now()]);
      await tx.query("update party_members m set guest = false from parties p where p.id = m.party_id and p.crew_id = $1 and m.user_id = $2", [crewId, user.id]);
      return true;
    });
    if (joined) {
      const members = await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [crewId]);
      ctx.live.notify(members.map((m) => m.user_id), { type: "crew.changed", crewId });
    }
    return { crewId: joined ? crewId : null };
  });
}

/** The groups waiting for my yes, for the Crew tab. */
export async function crewOffersFor(ctx: Context, userId: string): Promise<{ crewId: string; name: string; from: string | null; members: number }[]> {
  const rows = await ctx.db.query<{ crew_id: string; name: string; offered_by: string | null; members: number }>(
    `select o.crew_id, c.name, u.display_name as offered_by, (select count(*)::int from crew_members m where m.crew_id = c.id) as members
     from crew_offers o join crews c on c.id = o.crew_id left join users u on u.id = o.offered_by where o.user_id = $1 order by o.at desc`,
    [userId],
  );
  return rows.map((r) => ({ crewId: r.crew_id, name: r.name, from: r.offered_by, members: r.members }));
}
