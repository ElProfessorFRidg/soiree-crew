import type { Context } from "./context";

// N-28: who an SOS reaches. The app may only say "sent" about people the server really found, so the
// same rule decides who is told, who sees the alert and who can close it.

/**
 * Viewer `v` is reached by the sender `s` through crew `c`, or by being at party `p`. A guest from
 * outside the crew reaches the people at the party, not the whole crew that invited them.
 */
const reaches = (v: string, s: string, c: string, p: string) => `(
  (exists (select 1 from crew_members x where x.crew_id = ${c} and x.user_id = ${v}) and exists (select 1 from crew_members y where y.crew_id = ${c} and y.user_id = ${s}))
  or exists (select 1 from party_members z where z.party_id = ${p} and z.user_id = ${v} and z.response = 'going'))`;

const WAY_HOME_MS = 12 * 3_600_000;

/** For a query on `sos_alerts a`: the alerts of others that reach this person. */
export const REACHES_ME = (me: string) => `(a.user_id <> ${me} and ${reaches(me, "a.user_id", "a.crew_id", "a.party_id")})`;

export interface Reached {
  user_id: string;
  display_name: string;
}

export const reachedBy = (ctx: Context, userId: string, crewId: string, partyId: string | null): Promise<Reached[]> =>
  ctx.db.query<Reached>(`select u.id as user_id, u.display_name from users u where u.id <> $1 and ${reaches("u.id", "$1", "$2", "$3::uuid")} order by u.display_name, u.id`, [userId, crewId, partyId]);

/**
 * The crews an alert goes through: the party's when somebody there can hear it, otherwise every crew
 * of mine with someone in it. A party that is gone or not mine never blocks a call for help. People met
 * for one night are reached that night and on the way home, not for good: an SOS rings through a mute.
 */
export async function sosTargets(ctx: Context, userId: string, partyId: string | null): Promise<{ crewId: string; partyId: string | null; reached: Reached[] }[]> {
  if (partyId) {
    const party = (
      await ctx.db.query<{ crew_id: string }>(
        `select p.crew_id from parties p where p.id = $1 and (
           exists (select 1 from crew_members c where c.crew_id = p.crew_id and c.user_id = $2) or exists (select 1 from party_members g where g.party_id = p.id and g.user_id = $2 and g.response = 'going'))
           and coalesce(p.closed_at, p.ends_at) >= $3`,
        [partyId, userId, ctx.now() - WAY_HOME_MS],
      )
    )[0];
    if (party) {
      const reached = await reachedBy(ctx, userId, party.crew_id, partyId);
      if (reached.length) return [{ crewId: party.crew_id, partyId, reached }];
    }
  }
  const crews = await ctx.db.query<{ crew_id: string }>("select crew_id from crew_members where user_id = $1", [userId]);
  const all = await Promise.all(crews.map(async ({ crew_id: crewId }) => ({ crewId, partyId: null, reached: await reachedBy(ctx, userId, crewId, null) })));
  return all.filter((t) => t.reached.length > 0);
}
