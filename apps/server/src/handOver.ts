import { newId } from "./crypto";
import type { Db } from "./db";

/** What a night brings along when it changes hands; the rest hangs off the party itself. */
const OF_THE_NIGHT = ["pools", "game_results", "sos_alerts", "notifications", "conversations"] as const;

/**
 * Call before the last person of a crew goes. A night that began without a crew belongs to everyone who
 * was there, so it does not go with them: one of the others holds it from now on, without a crew again.
 * Anything the crew did besides goes with the crew, as for any other, and is never shown to that person.
 * The crews stay locked until the caller is done, so of two people leaving at once the second is the last.
 */
export async function handOverNights(tx: Db, userId: string, crewId: string | null, now: number): Promise<void> {
  await tx.query("select id from crews where ($2::uuid is null or id = $2) and id in (select crew_id from crew_members where user_id = $1) order by id for update", [userId, crewId]);
  const nights = await tx.query<{ id: string; name: string; time_zone: string; heir: string }>(
    `select distinct on (p.id) p.id, p.name, c.time_zone, m.user_id as heir
     from parties p join crews c on c.id = p.crew_id
     join crew_members mine on mine.crew_id = p.crew_id and mine.user_id = $1
     join party_members m on m.party_id = p.id and m.user_id <> $1 and m.response = 'going'
     where p.without_crew and ($2::uuid is null or p.crew_id = $2)
       and not exists (select 1 from crew_members o where o.crew_id = p.crew_id and o.user_id <> $1)
     order by p.id, m.arrived_at nulls last, m.user_id`,
    [userId, crewId],
  );
  for (const night of nights) {
    const id = newId();
    await tx.query("insert into crews (id, name, created_by, created_at, saved, time_zone) values ($1, $2, $3, $4, false, $5)", [id, night.name.slice(0, 40), night.heir, now, night.time_zone]);
    await tx.query("insert into crew_members (crew_id, user_id, role, joined_at) values ($1, $2, 'admin', $3)", [id, night.heir, now]);
    await tx.query("update party_members set guest = (user_id <> $2) where party_id = $1", [night.id, night.heir]);
    await tx.query("update parties set crew_id = $2, created_by = $3 where id = $1", [night.id, id, night.heir]);
    await tx.query("update crew_invites set crew_id = $2 where party_id = $1", [night.id, id]);
    for (const table of OF_THE_NIGHT) await tx.query(`update ${table} set crew_id = $2 where party_id = $1 and crew_id is not null`, [night.id, id]);
  }
}
