import type { Db } from "./db";

/** Tonight, not the start of a week away: a trip runs for days. */
const TONIGHT_MS = 12 * 3_600_000;

/**
 * Drinks and water logged since the party began, before saying "I'm in" or before the party was even
 * created, belong to it too. Without this the figure shows and the drinks stay at zero.
 */
export async function bringInMyNight(db: Db, partyId: string, userId: string, now: number): Promise<void> {
  const window = [partyId, userId, now, now - TONIGHT_MS];
  const drinks = await db.query(
    `update drinks d set party_id = p.id, updated_at = $3 from parties p
     where p.id = $1 and d.user_id = $2 and d.party_id is null and d.deleted_at is null and d.consumed_at between greatest(p.starts_at, $4) and least(p.ends_at, $3) returning d.id`,
    window,
  );
  const water = await db.query(
    `update water w set party_id = p.id, updated_at = $3 from parties p
     where p.id = $1 and w.user_id = $2 and w.party_id is null and w.deleted_at is null and w.at between greatest(p.starts_at, $4) and least(p.ends_at, $3) returning w.id`,
    window,
  );
  if (!drinks.length && !water.length) return;
  await db.query("update party_members set last_activity_at = greatest(coalesce(last_activity_at, 0), $3), last_seen_at = greatest(coalesce(last_seen_at, 0), $3), arrived_at = coalesce(arrived_at, $3) where party_id = $1 and user_id = $2", [partyId, userId, now]);
}
