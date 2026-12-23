import { holdsAlcohol } from "../alcohol";
import { AC_CONFIG, CONFIRMABLE_MS } from "../anticheat";
import { purgeRevokedSessions, type Context } from "../context";
import { computeBoard, drinkingLeaderboardEnabled } from "../routes/leaderboards";
import { crewTimeZone, type Takeover } from "../territory";
import { closeEnded, HOME_ASKED, HOME_WINDOW_MS, WAS_THERE } from "../partyLife";
import { claimMark, notifyLater, releaseHeld } from "./notify";
import { sweepOuting } from "../outing";
import { sweepPartySoon } from "../plans";
import { sweepClosingSoon } from "../suggestions";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** N-25: the crew hears who is not home this long after the night ended. */
const NOT_HOME_AFTER_MS = 60 * MINUTE_MS;
/** O-40: a party ended by hand can be taken back; nobody is asked about its end before that. */
const CLOSE_UNDO_MS = 5 * MINUTE_MS;
/** O-40: a plan that changes this close to its start cannot wait for the morning. */
const PLAN_SOON_MS = 12 * HOUR_MS;
/** RANK-02: at most one "X just overtook you" per pair per hour. */
const OVERTAKE_GAP_MS = HOUR_MS;

async function nameOf(ctx: Context, userId: string): Promise<string> {
  return (await ctx.db.query<{ display_name: string }>("select display_name from users where id = $1", [userId]))[0]?.display_name ?? "";
}

async function crewMembers(ctx: Context, crewId: string): Promise<string[]> {
  return (await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [crewId])).map((m) => m.user_id);
}

async function goingMembers(ctx: Context, partyId: string): Promise<string[]> {
  return (await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [partyId])).map((m) => m.user_id);
}

/** The people at the party now: they showed up and are not home. Nobody else can say what is in a glass, or cares who is ahead. */
async function stillThere(ctx: Context, partyId: string): Promise<string[]> {
  const rows = await ctx.db.query<{ user_id: string }>(`select m.user_id from party_members m where m.party_id = $1 and m.response = 'going' and m.home_safe_at is null and ${WAS_THERE}`, [partyId]);
  return rows.map((m) => m.user_id);
}

/** O-40: whoever said yes hears that the party moved, in time or in place, or is off. The party may be gone: only its crew is named. */
export async function notifyPlanChanged(
  ctx: Context,
  kind: "partyMoved" | "partyCancelled",
  party: { id: string; crew_id: string; name: string; starts_at: number },
  actorId: string,
  going: readonly string[],
  startsAt = party.starts_at,
  /** The new place, when it changed. */
  place?: string,
): Promise<void> {
  const soon = Math.min(party.starts_at, startsAt) - ctx.now() < PLAN_SOON_MS;
  await notifyLater(ctx, going, {
    kind,
    actorId,
    crewId: party.crew_id,
    refId: party.id,
    ...(kind === "partyMoved" ? { partyId: party.id, collapseKey: `moved:${party.id}` } : {}),
    ...(soon ? { urgentFor: new Set(going) } : {}),
    params: { name: await nameOf(ctx, actorId), party: party.name, startsAt, ...(place ? { place, placeOnly: startsAt === party.starts_at } : {}) },
  });
}

type Night = { id: string; crew_id: string; name: string };

/** N-41: the people at the party can join before it starts. */
export async function notifyMissionsOpen(ctx: Context, party: Night, userId: string): Promise<void> {
  await notifyLater(ctx, await stillThere(ctx, party.id), { kind: "missionsOpen", actorId: userId, partyId: party.id, crewId: party.crew_id, refId: party.id, collapseKey: `missions:${party.id}`, params: { name: await nameOf(ctx, userId) } });
}

/** N-41: only the target can say whether it is true. */
export async function notifyMissionClaim(ctx: Context, party: Night, userId: string, targetId: string): Promise<void> {
  await notifyLater(ctx, [targetId], { kind: "missionClaim", actorId: userId, partyId: party.id, crewId: party.crew_id, refId: party.id, collapseKey: `claim:${party.id}`, params: { name: await nameOf(ctx, userId) } });
}

/** N-43: whoever said yes and is not home hears where everyone is going; so does someone still on their way. */
export async function notifyMoveOn(ctx: Context, party: Night, userId: string, stop: { id: string; name: string }): Promise<void> {
  const rows = await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going' and home_safe_at is null", [party.id]);
  await notifyLater(ctx, rows.map((m) => m.user_id), { kind: "moveOn", actorId: userId, partyId: party.id, crewId: party.crew_id, refId: party.id, collapseKey: `move:${party.id}`, params: { name: await nameOf(ctx, userId), venue: stop.name } });
}

/** N-03: the crew hears about a "who's in?" call; the reply buttons answer it (QOL-03). */
export async function notifyOutCall(ctx: Context, crewId: string, callId: string, userId: string): Promise<void> {
  await notifyLater(ctx, await crewMembers(ctx, crewId), { kind: "outCall", actorId: userId, crewId, refId: callId, params: { name: await nameOf(ctx, userId) } });
}

/** N-28: every member of the crew, at once, whatever their settings. */
export async function notifySos(ctx: Context, crewId: string, partyId: string | null, alertId: string, userId: string): Promise<void> {
  await notifyLater(ctx, await crewMembers(ctx, crewId), { kind: "sos", actorId: userId, crewId, partyId, refId: alertId, params: { name: await nameOf(ctx, userId) } });
}

/** N-36: the others at the party, quietly; the night watch picks who hears first (nearest). */
export async function notifyUnwell(ctx: Context, partyId: string, userId: string, recipients: string[]): Promise<void> {
  await notifyLater(ctx, recipients, { kind: "unwell", actorId: userId, partyId, collapseKey: `unwell:${partyId}:${userId}`, params: { name: await nameOf(ctx, userId) } });
}

/** N-29: the night watch decided a member has been quiet longer than the party's threshold. */
export async function notifyQuiet(ctx: Context, partyId: string, userId: string, recipients: string[]): Promise<void> {
  await notifyLater(ctx, recipients, { kind: "quietMember", actorId: userId, partyId, refId: userId, params: { name: await nameOf(ctx, userId) } });
}

/** O-88: an estimate past 2.0 g/L; the others at the party should go and look. */
export async function notifyDanger(ctx: Context, partyId: string, userId: string, recipients: string[]): Promise<void> {
  await notifyLater(ctx, recipients, { kind: "danger", actorId: userId, partyId, refId: userId, params: { name: await nameOf(ctx, userId) } });
}

/** SEC-07: the phones already signed in hear about a new one. */
export async function notifyNewDevice(ctx: Context, userId: string): Promise<void> {
  await notifyLater(ctx, [userId], { kind: "newDevice" });
}

/** Who is known to be at a party that is on right now: seen there, and not home since. */
async function presentAtParty(ctx: Context, partyId: string): Promise<Set<string>> {
  const rows = await ctx.db.query<{ user_id: string }>(
    `select m.user_id from party_members m join parties p on p.id = m.party_id
     where p.id = $1 and p.closed_at is null and p.starts_at <= $2 and p.ends_at >= $2
       and m.response = 'going' and m.home_safe_at is null and (m.arrived_at is not null or m.last_activity_at >= p.starts_at)`,
    [partyId, ctx.now()],
  );
  return new Set(rows.map((r) => r.user_id));
}

/**
 * MSG-04: content-free, one unread row per conversation however many messages come in. Whoever muted
 * the conversation gets nothing (MSG-12). "We're leaving, where are you?" cannot wait for the morning:
 * a party's own chat is not held for the people who are there (QOL-20).
 */
export async function notifyChatMessage(ctx: Context, conversation: { id: string; party_id: string | null; crew_id: string | null }, members: string[], senderId: string): Promise<void> {
  const muted = new Set((await ctx.db.query<{ user_id: string }>("select user_id from conversation_mutes where conversation_id = $1", [conversation.id])).map((r) => r.user_id));
  const recipients = members.filter((id) => !muted.has(id));
  await notifyLater(ctx, recipients, {
    kind: "chatMessage",
    actorId: senderId,
    partyId: conversation.party_id,
    crewId: conversation.crew_id,
    refId: conversation.id,
    collapseKey: `chat:${conversation.id}`,
    ...(conversation.party_id ? { urgentFor: await presentAtParty(ctx, conversation.party_id) } : {}),
  });
}

/**
 * N-18: someone logged a round for you; confirm it or say it is not yours from the notification
 * (QOL-03). Members read who paid, not who held the phone, and the payer that their round is in.
 */
export async function notifyRound(
  ctx: Context,
  partyId: string,
  roundId: string,
  memberIds: string[],
  actorId: string,
  paid: { payerId: string; shares: Record<string, number>; currency: string },
): Promise<void> {
  const payer = await nameOf(ctx, paid.payerId);
  const event = { kind: "round" as const, actorId, partyId, refId: roundId };
  await notifyLater(ctx, [paid.payerId], { ...event, params: { name: await nameOf(ctx, actorId), payer, payerIsYou: true } });
  const others = memberIds.filter((id) => id !== paid.payerId);
  // Shares differ by a cent at most; older apps only know `name`, and it has to be the payer's.
  for (const share of new Set(others.map((id) => paid.shares[id] ?? 0)))
    await notifyLater(
      ctx,
      others.filter((id) => (paid.shares[id] ?? 0) === share),
      { ...event, params: { name: payer, payer, ...(share ? { share, currency: paid.currency } : {}) } },
    );
}

/** TER-04: "X just took Bar Y from you" to the dethroned boss; the rest of the crew hears who rules it now. */
export async function notifyTakeover(ctx: Context, crewId: string, takeover: Takeover): Promise<void> {
  if (!takeover.bossId) return;
  const venue = (await ctx.db.query<{ name: string }>("select name from venues where id = $1", [takeover.venueId]))[0]?.name ?? "";
  const params = { name: await nameOf(ctx, takeover.bossId), venue };
  const members = await crewMembers(ctx, crewId);
  if (takeover.takenFrom) await notifyLater(ctx, [takeover.takenFrom], { kind: "takeover", actorId: takeover.bossId, crewId, refId: takeover.venueId, params: { ...params, mine: true } });
  await notifyLater(
    ctx,
    members.filter((id) => id !== takeover.takenFrom),
    { kind: "takeover", actorId: takeover.bossId, crewId, refId: takeover.venueId, params: { ...params, mine: false } },
  );
}

/** AC-09: a rejected check-in is a cheat attempt the crew sees; it opens the venue page, where an admin can overturn it. */
export async function notifyCheatAttempt(ctx: Context, crewId: string, venueId: string, userId: string, checkInId: string): Promise<void> {
  const venue = (await ctx.db.query<{ name: string }>("select name from venues where id = $1", [venueId]))[0]?.name ?? "";
  await notifyLater(ctx, await crewMembers(ctx, crewId), {
    kind: "cheatAttempt",
    actorId: userId,
    crewId,
    refId: venueId,
    params: { name: await nameOf(ctx, userId), venue, checkInId },
  });
}

/** O-41: once per person per party, to the people who were really there. */
export async function notifyRecapReady(ctx: Context, partyId: string): Promise<void> {
  const party = (await ctx.db.query<{ name: string; crew_id: string }>("select name, crew_id from parties where id = $1", [partyId]))[0];
  if (!party) return;
  const present = await ctx.db.query<{ user_id: string }>(`select m.user_id from party_members m where m.party_id = $1 and m.response = 'going' and ${WAS_THERE}`, [partyId]);
  // Alone and nothing kept: there is no story to open.
  if (present.length < 2) {
    const kept = await ctx.db.query(
      `select 1 where exists (select 1 from drinks where party_id = $1 and deleted_at is null) or exists (select 1 from photos where party_id = $1)
         or exists (select 1 from check_ins where party_id = $1 and verdict = 'accepted' and private = false)`,
      [partyId],
    );
    if (!kept.length) return;
  }
  const recipients: string[] = [];
  for (const { user_id: userId } of present) if (await claimMark(ctx, userId, `recap:${partyId}`)) recipients.push(userId);
  await notifyLater(ctx, recipients, { kind: "recapReady", partyId, crewId: party.crew_id, refId: partyId, params: { party: party.name } });
}

/**
 * RANK-02: after drinks change, compare the party's live board with the last one seen. Whoever
 * moved above someone tells them, at most once an hour per pair. The board is the verified one
 * (RANK-06, RANK-07), and only while the crew plays it.
 */
export async function checkOvertakes(ctx: Context, partyId: string): Promise<void> {
  try {
    const party = (
      await ctx.db.query<{ crew_id: string; starts_at: number; ends_at: number; closed_at: number | null; created_by: string; leaderboard_enabled: boolean }>(
        "select p.crew_id, p.starts_at, p.ends_at, p.closed_at, p.created_by, c.leaderboard_enabled from parties p join crews c on c.id = p.crew_id where p.id = $1",
        [partyId],
      )
    )[0];
    const now = ctx.now();
    if (!party || !party.leaderboard_enabled || !drinkingLeaderboardEnabled() || party.closed_at !== null || party.starts_at > now || party.ends_at < now) return;
    const going = new Set(await goingMembers(ctx, partyId));
    const board = (
      await computeBoard(ctx, party.crew_id, party.starts_at - AC_CONFIG.drinks.partyPreMinutes * MINUTE_MS, party.ends_at, await crewTimeZone(ctx.db, party.crew_id), "drinks", party.created_by)
    ).filter((row) => going.has(row.userId));
    const previous = new Map(
      (await ctx.db.query<{ user_id: string; rank: number }>("select user_id, rank from party_board_ranks where party_id = $1", [partyId])).map((r) => [r.user_id, r.rank]),
    );
    for (const row of board) {
      await ctx.db.query(
        `insert into party_board_ranks (party_id, user_id, rank) values ($1, $2, $3)
         on conflict (party_id, user_id) do update set rank = excluded.rank`,
        [partyId, row.userId, row.rank],
      );
    }
    if (!previous.size) return;
    const there = new Set(await stillThere(ctx, partyId));
    for (const climber of board) {
      const before = previous.get(climber.userId);
      if (climber.value <= 0 || before === undefined) continue;
      for (const other of board) {
        const otherBefore = previous.get(other.userId);
        // Level or ahead before, strictly behind now. Being passed while still at zero is no news.
        if (other.userId === climber.userId || otherBefore === undefined || other.value <= 0) continue;
        if (otherBefore <= before && other.rank > climber.rank && there.has(other.userId) && (await claimMark(ctx, other.userId, `overtake:${partyId}:${climber.userId}`, OVERTAKE_GAP_MS))) {
          await notifyLater(ctx, [other.userId], { kind: "overtaken", actorId: climber.userId, partyId, crewId: party.crew_id, params: { name: climber.name } });
        }
      }
    }
  } catch {
    // The board is a game: a failure here never touches the drink that was just logged.
  }
}

/** At most one "confirm a drink" per drinker per recipient every 20 minutes. */
const CONFIRM_ASK_GAP_MS = 20 * MINUTE_MS;

/**
 * AC-07: keeps the one "drinks to confirm" row of each person true: as many drinks as nobody has
 * confirmed yet, and read once none is left or the party is over. Every open row, or one party's.
 */
export async function settleDrinkConfirmations(ctx: Context, partyId: string | null = null): Promise<void> {
  const now = ctx.now();
  const rows = await ctx.db.query<{ id: string; user_id: string; count: number; read_at: number | null; waiting: number }>(
    `select n.id, n.user_id, n.count, n.read_at,
            (select count(*)::int from drinks d
             where d.party_id = n.party_id and d.user_id <> n.user_id and d.deleted_at is null and d.consumed_at > $2 and ${holdsAlcohol("d")}
               and p.closed_at is null and p.ends_at >= $1 and c.leaderboard_enabled
               and not exists (select 1 from drink_confirmations x where x.drink_id = d.id)) as waiting
     from notifications n join parties p on p.id = n.party_id join crews c on c.id = p.crew_id
     where n.kind = 'confirmDrink' and (n.party_id = $3 or ($3::uuid is null and n.read_at is null))`,
    [now, now - CONFIRMABLE_MS, partyId],
  );
  for (const row of rows) {
    if (row.waiting === row.count || (row.waiting === 0 && row.read_at !== null)) continue;
    if (row.waiting) await ctx.db.query("update notifications set count = $2 where id = $1", [row.id, row.waiting]);
    else await ctx.db.query("update notifications set read_at = $2 where id = $1 and read_at is null", [row.id, now]);
    ctx.live.notify([row.user_id], { type: "notification", id: row.id, kind: "confirmDrink", alert: false });
  }
}

/**
 * AC-07: a member logged a drink in a live crew party. The others who are there and not home are asked to
 * confirm it so it can count on the crew board, in one row per party. The push is generic (the name
 * stays in the inbox, never on the lock screen, QOL-27).
 */
export async function askDrinkConfirmations(ctx: Context, partyId: string, drinkerId: string): Promise<void> {
  try {
    const party = (
      await ctx.db.query<{ crew_id: string; starts_at: number; ends_at: number; closed_at: number | null; leaderboard_enabled: boolean }>(
        "select p.crew_id, p.starts_at, p.ends_at, p.closed_at, c.leaderboard_enabled from parties p join crews c on c.id = p.crew_id where p.id = $1",
        [partyId],
      )
    )[0];
    const now = ctx.now();
    if (!party || !party.leaderboard_enabled || !drinkingLeaderboardEnabled() || party.closed_at !== null || party.starts_at > now || party.ends_at < now) return;
    // A drink added hours later has nothing left to confirm.
    const fresh = await ctx.db.query(`select 1 from drinks where party_id = $1 and user_id = $2 and deleted_at is null and consumed_at > $3 and ${holdsAlcohol()} limit 1`, [partyId, drinkerId, now - CONFIRMABLE_MS]);
    if (!fresh.length) return;
    const recipients: string[] = [];
    for (const userId of await stillThere(ctx, partyId)) {
      if (userId !== drinkerId && (await claimMark(ctx, userId, `confirmDrink:${partyId}:${drinkerId}`, CONFIRM_ASK_GAP_MS))) recipients.push(userId);
    }
    if (recipients.length) {
      const collapseKey = `confirm:${partyId}`;
      // The row they already read gives way to the new one: never two for the same party.
      await ctx.db.query("delete from notifications where collapse_key = $1 and user_id = any($2::uuid[]) and read_at is not null", [collapseKey, recipients]);
      await notifyLater(ctx, recipients, { kind: "confirmDrink", actorId: drinkerId, partyId, crewId: party.crew_id, collapseKey, params: { name: await nameOf(ctx, drinkerId) } });
    }
    await settleDrinkConfirmations(ctx, partyId);
  } catch {
    // Asking is a courtesy: it never touches the drink that was just logged.
  }
}

/** N-25: whoever was there and has not said they are home is asked once; an hour later the others hear who is missing, in one go. */
async function checkHome(ctx: Context, partyId: string, endedAt: number): Promise<void> {
  const people = await ctx.db.query<{ user_id: string; display_name: string; home_safe_at: number | null }>(
    `select m.user_id, u.display_name, m.home_safe_at from party_members m join users u on u.id = m.user_id
     where m.party_id = $1 and m.response = 'going' and ${WAS_THERE} order by u.display_name`,
    [partyId],
  );
  const out = people.filter((m) => m.home_safe_at === null);
  for (const { user_id: userId } of out) {
    // Two parties the same night end with one question.
    if ((await claimMark(ctx, userId, `homecheck:${partyId}`)) && (await claimMark(ctx, userId, HOME_ASKED, HOME_WINDOW_MS)))
      await notifyLater(ctx, [userId], { kind: "homeCheck", partyId, refId: partyId });
  }
  if (endedAt >= ctx.now() - NOT_HOME_AFTER_MS) return;
  for (const { user_id: userId } of people) {
    const missing = out.filter((m) => m.user_id !== userId);
    if (!missing.length || !(await claimMark(ctx, userId, `nothome:${partyId}`))) continue;
    await notifyLater(ctx, [userId], {
      kind: "notHome",
      ...(missing.length === 1 ? { actorId: missing[0]!.user_id } : {}),
      partyId,
      refId: missing[0]!.user_id,
      params: { name: missing.map((m) => m.display_name).join(", "), count: missing.length },
    });
  }
}

/**
 * Events nobody's request causes: a member gone quiet (N-29), the end-of-night home check and
 * who is still not home (N-25), recaps of parties that closed on their own (O-41), and what
 * waited for the end of quiet hours (QOL-20). Runs every minute.
 */
export async function sweepNotifications(ctx: Context): Promise<void> {
  const now = ctx.now();
  // Coarse positions past their 30 min go; settled nudges teach each habit.
  await sweepOuting(ctx);

  // QOL-17: half an hour before a venue closes, the people checked in there hear it.
  await sweepClosingSoon(ctx).catch(() => undefined);
  await sweepPartySoon(ctx).catch(() => undefined);

  // AC-07: a drink someone confirmed, a drink too old, a party that ended.
  await settleDrinkConfirmations(ctx).catch(() => undefined);

  // N-29 quiet members are found by the night watch (nightWatch.ts), with each party's own threshold.

  // O-40: a party whose people are still out is not over, whatever its planned end says.
  await closeEnded(ctx);
  const ended = await ctx.db.query<{ id: string; kind: string; ends_at: number; closed_at: number }>(
    "select id, kind, ends_at, closed_at from parties where closed_at <= $1 and closed_at > $2 order by closed_at desc",
    [now, now - 24 * HOUR_MS],
  );
  for (const party of ended) {
    await notifyRecapReady(ctx, party.id);
    // A trip ends on the way back, in the daytime: nobody is asked.
    if (party.kind === "trip" || party.closed_at < now - HOME_WINDOW_MS) continue;
    if (party.closed_at < party.ends_at && now - party.closed_at < CLOSE_UNDO_MS) continue;
    await checkHome(ctx, party.id, party.closed_at);
  }

  await releaseHeld(ctx);
  await ctx.db.query("delete from notification_party_mutes where until < $1", [now]);
  await ctx.db.query("delete from notification_marks where at < $1", [now - 3 * 24 * HOUR_MS]);
  await purgeRevokedSessions(ctx);
}

/** Starts the minute-by-minute sweep; returns a stop function. */
export function startNotificationSweeper(ctx: Context, log: (error: unknown) => void): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void sweepNotifications(ctx)
      .catch(log)
      .finally(() => (running = false));
  }, MINUTE_MS);
  timer.unref();
  return () => clearInterval(timer);
}
