import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AC_CONFIG } from "../anticheat";
import { assertCrewMember, belongingTo, HttpError, requireUser, type Context } from "../context";
import { RateLimiter } from "../ratelimit";
import { updateBoss } from "../territory";
import { OPEN_CHECK_IN_MS } from "../partyLife";

/** Two knocks closer than this, by the server's clock, are one cheers. */
const MATCH_MS = 1_500;
/** A check-in this recent and still open is "where you are" for the proximity proof. */

/**
 * JOY-01: phones knocked together. The server pairs two knocks from the same crew; both phones then
 * play the clink. When both people are checked in at the same bar, the cheers confirms each other's
 * check-in, like a one-tap confirmation from someone who is there (AC-04).
 */
export function cheersRoutes(app: FastifyInstance, ctx: Context): void {
  const knocks = new RateLimiter(30, 60 * 60_000, ctx.now);

  app.post("/v1/cheers", async (request) => {
    const user = requireUser(request);
    knocks.check(user.id);
    const { crewId, partyId } = z.object({ crewId: z.string().uuid(), partyId: z.string().uuid().nullish() }).parse(request.body);
    // Guests of the party cheers with the people there, without being in the crew.
    if (!(await belongingTo(ctx, user.id, crewId, partyId, [user.id])).has(user.id)) throw new HttpError(404, "not_found");
    const now = ctx.now();
    const inCrew = (await ctx.db.query("select 1 from crew_members where crew_id = $1 and user_id = $2", [crewId, user.id])).length > 0;
    if (!inCrew && !(await ctx.db.query("select 1 from parties where id = $1 and closed_at is null and starts_at <= $2 and ends_at >= $2", [partyId, now])).length) throw new HttpError(409, "party_not_live");
    const outcome = await ctx.db.transaction(async (tx) => {
      const other = (
        await tx.query<{ id: string; user_id: string }>(
          // Two people of the crew, or two people of the same party.
          `select id, user_id from cheer_bumps b where crew_id = $1 and user_id <> $2 and not matched and at between $3 and $4
             and (party_id = $6 or ($7 and exists (select 1 from crew_members m where m.crew_id = b.crew_id and m.user_id = b.user_id)))
           order by abs(at - $5) limit 1 for update`,
          [crewId, user.id, now - MATCH_MS, now + MATCH_MS, now, partyId ?? null, inCrew],
        )
      )[0];
      if (!other) {
        await tx.query("insert into cheer_bumps (id, user_id, crew_id, party_id, at) values ($1, $2, $3, $4, $5)", [randomUUID(), user.id, crewId, partyId ?? null, now]);
        return null;
      }
      await tx.query("update cheer_bumps set matched = true where id = $1", [other.id]);
      // Same bar, both still there. A cheers vouches like a one-tap confirmation (AC-04), with the same
      // rules: only someone whose own check-in stood on its own signals can vouch, the nightly cap
      // applies, and two unverified check-ins can never lift each other.
      const open = await tx.query<{ id: string; user_id: string; venue_id: string; venue_crew: string; private: boolean; verdict: string; corroborated: boolean }>(
        `select distinct on (c.user_id) c.id, c.user_id, c.venue_id, v.crew_id as venue_crew, c.private, c.verdict, c.corroborated
         from check_ins c join venues v on v.id = c.venue_id
         where c.user_id = any($1::uuid[]) and c.ended_at is null and c.at > $2 and c.verdict in ('accepted', 'unverified')
         order by c.user_id, c.at desc`,
        [[user.id, other.user_id], now - OPEN_CHECK_IN_MS],
      );
      const mine = open.find((c) => c.user_id === user.id);
      const theirs = open.find((c) => c.user_id === other.user_id);
      const venueId = mine && theirs && mine.venue_id === theirs.venue_id ? mine.venue_id : null;
      let lifted = false;
      if (venueId) {
        for (const [checkIn, voucher] of [
          [mine!, theirs!],
          [theirs!, mine!],
        ] as const) {
          if (checkIn.verdict !== "unverified" || voucher.verdict !== "accepted" || voucher.corroborated) continue;
          const recent = await tx.query<{ n: number }>("select count(*)::int as n from checkin_confirmations where confirmer_id = $1 and at > $2", [
            voucher.user_id,
            now - 12 * 3_600_000,
          ]);
          if (recent[0]!.n >= AC_CONFIG.peers.confirmsPerNight) continue;
          await tx.query("insert into checkin_confirmations (check_in_id, confirmer_id, at) values ($1, $2, $3) on conflict do nothing", [checkIn.id, voucher.user_id, now]);
          await tx.query("update check_ins set verdict = 'accepted', corroborated = true where id = $1 and verdict = 'unverified'", [checkIn.id]);
          lifted = true;
        }
      }
      await tx.query("insert into cheers (id, crew_id, user_a, user_b, venue_id, at) values ($1, $2, $3, $4, $5, $6)", [randomUUID(), crewId, other.user_id, user.id, venueId, now]);
      return { with: other.user_id, venueId, venueCrew: mine?.venue_crew ?? crewId, lifted, private: Boolean(mine?.private || theirs?.private) };
    });
    if (!outcome) return { matched: false };
    // Two friends can cheers in one crew at a bar of another: the crown belongs to the bar's own crew.
    if (outcome.lifted && outcome.venueId && !outcome.private) await updateBoss(ctx, outcome.venueCrew, outcome.venueId);
    const names = await ctx.db.query<{ id: string; display_name: string }>("select id, display_name from users where id = any($1::uuid[])", [[user.id, outcome.with]]);
    const nameOf = (id: string) => names.find((n) => n.id === id)?.display_name ?? "";
    ctx.live.notify([outcome.with], { type: "cheers", withUserId: user.id, withName: nameOf(user.id), proof: outcome.venueId !== null });
    return { matched: true, withUserId: outcome.with, withName: nameOf(outcome.with), proof: outcome.venueId !== null };
  });

  /** How many cheers each member gave this crew: a small stat for the recap and the crew. */
  app.get<{ Params: { id: string } }>("/v1/crews/:id/cheers", async (request) => {
    const user = requireUser(request);
    await assertCrewMember(ctx, request.params.id, user.id);
    const rows = await ctx.db.query<{ user_id: string; n: number }>(
      `select user_id, count(*)::int as n from (select user_a as user_id from cheers where crew_id = $1 union all select user_b from cheers where crew_id = $1) x
       group by user_id order by n desc`,
      [request.params.id],
    );
    return { counts: rows.map((r) => ({ userId: r.user_id, cheers: r.n })) };
  });
}
