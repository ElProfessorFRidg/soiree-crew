import { AC_CONFIG } from "./anticheat";
import { SEES_NIGHT } from "./context";
import type { Db } from "./db";
import { nightsBetween } from "./stats";

/** N-14: a party at least two people really came to. */
export interface PartyTogether {
  id: string;
  name: string;
  trip: boolean;
  startsAt: number;
  endsAt: number;
  /** Who gave a sign of life, guests included, and when. Always the start for a party: it is one night. */
  people: Map<string, number[]>;
}

/** One night the crew spent together: a party is one, a trip as many as it left traces of. */
export interface NightTogether {
  partyId: string;
  trip: boolean;
  /** YYYY-MM-DD, on the clock the caller asked for. */
  key: string;
  people: Set<string>;
}

/**
 * N-14, RANK-05: the crew's parties that at least two people came to, for every figure that counts
 * nights together. Saying "going" is not coming: it takes a trace, and any trace the server keeps
 * counts (activity or arrival during the party, a drink, a water, a check-in, home safe, a photo, a
 * round, an expense, a game). On a trip a trace left after the end says who came but not which
 * night, so it stands for the first one. [from, to) keeps the parties that touch it. With `viewerId`,
 * only the nights this person may see: for a figure that names them.
 */
export async function partiesTogether(db: Db, crewId: string, now: number, from = 0, to = Number.MAX_SAFE_INTEGER, viewerId: string | null = null): Promise<PartyTogether[]> {
  const rows = await db.query<{ id: string; name: string; trip: boolean; starts_at: number; ends_at: number; user_id: string; at: number }>(
    `with p as materialized (
       select id, name, kind = 'trip' as trip, starts_at, coalesce(closed_at, ends_at) as ends_at, starts_at - $5::bigint as opens_at from parties v
       where crew_id = $1 and starts_at <= $2 and starts_at < $4 and (starts_at >= $3 or (kind = 'trip' and coalesce(closed_at, ends_at) >= $3))
         and ($6::uuid is null or ${SEES_NIGHT("v", "$6::uuid")})
     ), traces as (
       select p.id, m.user_id, m.last_activity_at as at from p join party_members m on m.party_id = p.id where m.last_activity_at between p.opens_at and p.ends_at
       union all select p.id, m.user_id, m.arrived_at from p join party_members m on m.party_id = p.id where m.arrived_at between p.opens_at and p.ends_at
       union all select p.id, m.user_id, m.home_safe_at from p join party_members m on m.party_id = p.id where m.home_safe_at is not null
       union all select p.id, d.user_id, d.consumed_at from p join drinks d on d.party_id = p.id where d.deleted_at is null
       union all select p.id, w.user_id, w.at from p join water w on w.party_id = p.id where w.deleted_at is null
       union all select p.id, c.user_id, c.at from p join check_ins c on c.party_id = p.id where c.verdict = 'accepted' and c.private = false
       union all select p.id, f.user_id, f.created_at from p join photos f on f.party_id = p.id
       union all select p.id, r.payer_id, r.created_at from p join rounds r on r.party_id = p.id
       union all select p.id, x.member_id::uuid, r.created_at from p join rounds r on r.party_id = p.id cross join lateral json_array_elements_text(r.member_ids::json) x(member_id)
       union all select p.id, e.payer_id, e.created_at from p join expenses e on e.party_id = p.id where e.deleted_at is null
       union all select p.id, gm.user_id, g.played_at from p join game_results g on g.party_id = p.id join game_result_members gm on gm.result_id = g.id
     )
     select distinct p.id, p.name, p.trip, p.starts_at, p.ends_at, t.user_id,
            case when p.trip and t.at between p.starts_at and p.ends_at then t.at else p.starts_at end as at
     from traces t join p on p.id = t.id join party_members m on m.party_id = t.id and m.user_id = t.user_id and m.response = 'going'
     order by p.starts_at, p.id`,
    [crewId, now, from, to, AC_CONFIG.drinks.partyPreMinutes * 60_000, viewerId],
  );
  const parties = new Map<string, PartyTogether>();
  for (const r of rows) {
    const party = parties.get(r.id) ?? { id: r.id, name: r.name, trip: r.trip, startsAt: Number(r.starts_at), endsAt: Math.min(Number(r.ends_at), now), people: new Map<string, number[]>() };
    party.people.set(r.user_id, [...(party.people.get(r.user_id) ?? []), Number(r.at)]);
    parties.set(r.id, party);
  }
  return [...parties.values()].filter((p) => p.people.size >= 2);
}

/** The nights of these parties on one clock, those of [from, to) only, oldest first. */
export function nightsTogether(parties: readonly PartyTogether[], keyOf: (at: number) => string, from = 0, to = Number.MAX_SAFE_INTEGER): NightTogether[] {
  const nights: NightTogether[] = [];
  for (const p of parties) {
    const span = new Set(p.trip ? nightsBetween(p.startsAt, p.endsAt, keyOf) : [keyOf(p.startsAt)]);
    const byKey = new Map<string, Set<string>>();
    for (const [userId, moments] of p.people) {
      for (const at of moments) {
        if (at < from || at >= to) continue;
        const key = keyOf(at);
        if (span.has(key)) byKey.set(key, (byKey.get(key) ?? new Set<string>()).add(userId));
      }
    }
    for (const [key, people] of [...byKey].sort(([a], [b]) => a.localeCompare(b))) nights.push({ partyId: p.id, trip: p.trip, key, people });
  }
  return nights;
}

/** How many different nights each person was there for. */
export function nightsPerPerson(nights: readonly NightTogether[]): Map<string, number> {
  const keys = new Map<string, Set<string>>();
  for (const n of nights) for (const id of n.people) keys.set(id, (keys.get(id) ?? new Set<string>()).add(n.key));
  return new Map([...keys].map(([id, set]) => [id, set.size]));
}
