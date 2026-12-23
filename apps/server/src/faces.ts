import { audiencesOf, canSee, type Relation } from "./profileRules";
import type { Context } from "./context";
import { stablePhotoUrl } from "./routes/photos";

interface FaceRow {
  user_id: string;
  id: string;
  audiences: string | null;
  mate: boolean;
  friend: boolean;
}

/**
 * PROF-02: the profile photos this person may see: crew mates and friends who chose to show theirs
 * and whose identity they can see. Never a stranger's, never across a block.
 */
export async function facesFor(ctx: Context, viewerId: string): Promise<Map<string, string>> {
  const rows = await ctx.db.query<FaceRow>(
    `select * from (
       select p.user_id, p.id, r.audiences,
              exists (select 1 from crew_members x join crew_members y on y.crew_id = x.crew_id where x.user_id = $1 and y.user_id = p.user_id) as mate,
              exists (select 1 from friendships f where f.status = 'accepted' and ((f.user_a = $1 and f.user_b = p.user_id) or (f.user_b = $1 and f.user_a = p.user_id))) as friend
       from profile_photos p left join profiles r on r.user_id = p.user_id
       where p.shown and p.user_id <> $1
         and p.user_id in (
           select y.user_id from crew_members x join crew_members y on y.crew_id = x.crew_id where x.user_id = $1
           union select case when user_a = $1 then user_b else user_a end from friendships where (user_a = $1 or user_b = $1) and status = 'accepted')
         and not exists (select 1 from blocks b where (b.blocker = $1 and b.blocked = p.user_id) or (b.blocker = p.user_id and b.blocked = $1))
     ) seen where mate or friend`,
    [viewerId],
  );
  return new Map(rows.filter((r) => faceVisible(r.audiences, { me: false, friend: r.friend, crewMate: r.mate })).map((r) => [r.user_id, stablePhotoUrl(ctx, r.id)]));
}

/** A face follows the identity's audience, and stays among crew mates and friends even when the identity is public. */
export function faceVisible(audiences: string | null, relation: Relation): boolean {
  if (relation.me) return true;
  if (!relation.friend && !relation.crewMate) return false;
  return canSee(audiencesOf(audiences ? (JSON.parse(audiences) as Record<string, unknown>) : {}).identity, relation);
}

/** The phones that show this face ask for it again. */
export async function facesChanged(ctx: Context, userId: string): Promise<void> {
  const rows = await ctx.db.query<{ crew_id: string; user_id: string }>(
    "select y.crew_id, y.user_id from crew_members x join crew_members y on y.crew_id = x.crew_id where x.user_id = $1",
    [userId],
  );
  for (const crewId of new Set(rows.map((r) => r.crew_id))) ctx.live.notify(rows.filter((r) => r.crew_id === crewId).map((r) => r.user_id), { type: "crew.changed", crewId });
}
