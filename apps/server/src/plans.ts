import type { Context } from "./context";
import { claimMark, notifyUsers } from "./notifications/notify";
import { LAUNCH_WINDOW_MS, notifyPartyStarted, variant } from "./suggestions";

// N-04, O-36: what is planned reaches the people it is for. A poll asks the crew for its nights, a party
// set for later asks who comes, and a party planned a while ago says it is about to start.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The reminder comes this long before the start. */
export const REMIND_AHEAD_MS = 2 * HOUR_MS;
/** A plan made less than this before its start is still on everyone's mind: no reminder. */
const FRESH_PLAN_MS = 6 * HOUR_MS;
/** A plan this close to its start cannot wait for the morning. */
const PLAN_SOON_MS = 12 * HOUR_MS;
/** One person's polls and parties past this many in a day are kept without ringing anyone. */
const PLANS_PER_DAY = 6;

type Party = { id: string; crew_id: string; name: string; starts_at: number; ends_at: number; created_by: string };

const nameOf = async (ctx: Context, userId: string) => (await ctx.db.query<{ display_name: string }>("select display_name from users where id = $1", [userId]))[0]?.display_name ?? "";

async function plansTooMuch(ctx: Context, userId: string, crewId: string): Promise<boolean> {
  const rows = await ctx.db.query<{ n: number }>(
    `select ((select count(*) from parties where created_by = $1 and crew_id = $2 and created_at > $3)
           + (select count(*) from polls where created_by = $1 and crew_id = $2 and created_at > $3))::int as n`,
    [userId, crewId, ctx.now() - DAY_MS],
  );
  return (rows[0]?.n ?? 0) > PLANS_PER_DAY;
}

/** N-04: the rest of the crew hears that someone asks for their nights. */
export async function notifyPollOpened(ctx: Context, poll: { id: string; crewId: string; title: string }, userId: string): Promise<void> {
  if (await plansTooMuch(ctx, userId, poll.crewId)) return;
  const members = await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [poll.crewId]);
  await notifyUsers(ctx, members.map((m) => m.user_id), {
    kind: "pollOpened",
    actorId: userId,
    crewId: poll.crewId,
    refId: poll.id,
    params: { name: await nameOf(ctx, userId), poll: poll.title, v: variant() },
  });
}

/**
 * O-36: a party that starts now is news (QOL-17); one set for later asks who comes. People whose answer
 * is already known from a poll hear the date and are asked nothing; whoever said no hears nothing.
 */
export async function notifyNewParty(ctx: Context, party: Party): Promise<void> {
  const now = ctx.now();
  if (party.starts_at <= now + LAUNCH_WINDOW_MS) return notifyPartyStarted(ctx, party);
  if (await plansTooMuch(ctx, party.created_by, party.crew_id)) return;
  const members = await ctx.db.query<{ user_id: string; response: string }>("select user_id, response from party_members where party_id = $1 and response <> 'declined'", [party.id]);
  const name = await nameOf(ctx, party.created_by);
  for (const going of [true, false]) {
    const ids = members.filter((m) => (m.response === "going") === going).map((m) => m.user_id);
    await notifyUsers(ctx, ids, {
      kind: "partyPlanned",
      actorId: party.created_by,
      partyId: party.id,
      crewId: party.crew_id,
      refId: party.id,
      ...(party.starts_at - now < PLAN_SOON_MS ? { urgentFor: new Set(ids) } : {}),
      params: { name, party: party.name, startsAt: party.starts_at, v: variant(), ...(going ? { going } : {}) },
    });
  }
}

/**
 * The sweeper, every minute: a party planned a while ago is about to start, and someone has not answered.
 * Once per person and start time. Whoever said yes is reminded by their own phone, which needs no network.
 */
export async function sweepPartySoon(ctx: Context): Promise<void> {
  const now = ctx.now();
  const rows = await ctx.db.query<Party & { user_id: string }>(
    `select p.id, p.crew_id, p.name, p.starts_at, p.ends_at, p.created_by, m.user_id
     from parties p join party_members m on m.party_id = p.id
     where p.closed_at is null and p.starts_at > $1 and p.starts_at <= $2 and p.created_at < p.starts_at - $3::bigint and m.response = 'invited'`,
    [now, now + REMIND_AHEAD_MS, FRESH_PLAN_MS],
  );
  for (const row of rows) {
    if (!(await claimMark(ctx, row.user_id, `partySoon:${row.id}:${row.starts_at}`))) continue;
    await notifyUsers(ctx, [row.user_id], {
      kind: "partySoon",
      partyId: row.id,
      crewId: row.crew_id,
      refId: row.id,
      params: { party: row.name, startsAt: row.starts_at, v: variant() },
    });
  }
}
