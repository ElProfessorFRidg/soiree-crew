import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { assertCrewMember, HttpError, requireUser, SEES_NIGHT, type Context } from "../context";
import { newId } from "../crypto";
import { assertPublishable } from "../posting";
import { notifyOutCall, notifySos } from "../notifications/producers";
import { crewTimeZone } from "../territory";
import { audiencesOf, canSee } from "../profileRules";
import { REACHES_ME, reachedBy, sosTargets, type Reached } from "../sos";
import { dayBoundaryOf, nightOf, offsetMinutes, userClock } from "../time";

const night = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const DAY_MS = 24 * 3_600_000;

/** N-01: the window counts minutes from midnight of the night's date, past 24 h for after midnight. */
const statusSchema = z
  .object({
    night,
    status: z.enum(["going_out", "maybe", "home", "unavailable"]),
    fromMinute: z.number().int().min(0).max(36 * 60).nullable().optional(),
    toMinute: z.number().int().min(0).max(36 * 60).nullable().optional(),
    place: z.string().trim().max(60).optional(),
  })
  .refine((s) => s.fromMinute == null || s.toMinute == null || s.toMinute > s.fromMinute, { message: "window" });

/** One name per person, even when two of my crews reach them. */
const namesOf = (people: Reached[]) => [...new Map(people.map((p) => [p.user_id, p.display_name])).values()];

/** N-01: a status can be set for tonight and the six nights after, the span the board shows. */
const STATUS_DAYS_AHEAD = 6;

function addDays(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The statuses an answer to a call replaces. "No" answers one person: it says nothing to my other crews. */
const REPLACED_BY = { in: ["maybe", "home", "unavailable"], maybe: ["home", "unavailable"], no: [] } as const;

/** Everyone who shares a crew with the user: the only people who may see their status. */
async function crewMates(ctx: Context, userId: string): Promise<string[]> {
  const rows = await ctx.db.query<{ user_id: string }>(
    `select distinct m2.user_id from crew_members m1 join crew_members m2 on m2.crew_id = m1.crew_id where m1.user_id = $1`,
    [userId],
  );
  return rows.map((r) => r.user_id);
}

/** Every board my status or my calls show on. */
async function tellMates(ctx: Context, userId: string): Promise<void> {
  const mates = await crewMates(ctx, userId);
  const crews = await ctx.db.query<{ crew_id: string }>("select crew_id from crew_members where user_id = $1", [userId]);
  for (const crew of crews) ctx.live.notify(mates, { type: "crew.changed", crewId: crew.crew_id });
}

/** N-03: staying in takes back "I'm going out, who's in?", unless it already became a party. */
async function withdrawCalls(ctx: Context, userId: string, night: string): Promise<void> {
  const calls = await ctx.db.query<{ id: string }>("delete from out_calls where user_id = $1 and night = $2 and party_id is null returning id", [userId, night]);
  if (!calls.length) return;
  await ctx.db.query("update notifications set read_at = $2 where kind = 'outCall' and ref_id = any($1) and read_at is null", [calls.map((c) => c.id), ctx.now()]);
}

/** The statuses of other people that their own presence setting allows this viewer to see. Everyone here is a crew mate. */
async function filterByPresence<T extends { user_id: string }>(ctx: Context, viewerId: string, rows: T[]): Promise<T[]> {
  const owners = [...new Set(rows.map((r) => r.user_id).filter((id) => id !== viewerId))];
  if (!owners.length) return rows;
  const stored = await ctx.db.query<{ user_id: string; audiences: string }>("select user_id, audiences from profiles where user_id = any($1::uuid[])", [owners]);
  const friends = await ctx.db.query<{ other: string }>(
    `select case when user_a = $1 then user_b else user_a end as other from friendships where (user_a = $1 or user_b = $1) and status = 'accepted'`,
    [viewerId],
  );
  const friendIds = new Set(friends.map((f) => f.other));
  const audience = new Map(stored.map((r) => [r.user_id, audiencesOf(JSON.parse(r.audiences) as Record<string, unknown>).presence]));
  return rows.filter((r) => r.user_id === viewerId || canSee(audience.get(r.user_id) ?? "crews", { me: false, crewMate: true, friend: friendIds.has(r.user_id) }));
}

export function radarRoutes(app: FastifyInstance, ctx: Context): void {
  /** N-01: one gesture sets tonight's (or another night's) status. It expires with its night. */
  app.put("/v1/status", async (request) => {
    const user = requireUser(request);
    const input = statusSchema.parse(request.body);
    // N-01: tonight up to six nights ahead, one day of slack either side for a phone in another zone.
    const clock = await userClock(ctx.db, user.id);
    const firstCrew = (await ctx.db.query<{ crew_id: string }>("select m.crew_id from crew_members m join crews c on c.id = m.crew_id and c.saved where m.user_id = $1 order by m.joined_at limit 1", [user.id]))[0];
    const timeZone = clock.timeZone ?? (firstCrew ? await crewTimeZone(ctx.db, firstCrew.crew_id) : "Europe/Paris");
    const tonight = nightOf(ctx.now(), timeZone, clock.dayBoundaryHour);
    if (input.night < addDays(tonight, -1) || input.night > addDays(tonight, STATUS_DAYS_AHEAD + 1)) throw new HttpError(400, "invalid");
    // A window and a place only mean something when going out (or maybe).
    const out = input.status === "going_out" || input.status === "maybe";
    await ctx.db.query(
      `insert into night_statuses (user_id, night, status, from_minute, to_minute, place, updated_at) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (user_id, night) do update set status = $3, from_minute = $4, to_minute = $5, place = $6, updated_at = $7`,
      [user.id, input.night, input.status, out ? (input.fromMinute ?? null) : null, out ? (input.toMinute ?? null) : null, out ? (input.place ?? "") : "", ctx.now()],
    );
    // Statuses expire with their night: past ones are never shown, so they are not kept either.
    await ctx.db.query("delete from night_statuses where user_id = $1 and night < $2", [user.id, addDays(tonight, -1)]);
    if (!out) await withdrawCalls(ctx, user.id, input.night);
    await tellMates(ctx, user.id);
    return { ok: true };
  });

  app.delete<{ Params: { night: string } }>("/v1/status/:night", async (request, reply) => {
    const user = requireUser(request);
    const cleared = night.parse(request.params.night);
    await ctx.db.query("delete from night_statuses where user_id = $1 and night = $2", [user.id, cleared]);
    await withdrawCalls(ctx, user.id, cleared);
    await tellMates(ctx, user.id);
    return reply.status(204).send();
  });

  /** N-02 crew board: statuses for the next 7 nights and tonight's out calls with their replies. */
  app.get<{ Params: { id: string } }>("/v1/crews/:id/radar", async (request) => {
    const user = requireUser(request);
    await assertCrewMember(ctx, request.params.id, user.id);
    const timeZone = await crewTimeZone(ctx.db, request.params.id);
    // QOL-02: the board describes the evening of the person looking at it.
    const tonight = nightOf(ctx.now(), timeZone, await dayBoundaryOf(ctx.db, user.id));
    const last = addDays(tonight, STATUS_DAYS_AHEAD);
    const members = await ctx.db.query<{ user_id: string; display_name: string }>(
      "select m.user_id, u.display_name from crew_members m join users u on u.id = m.user_id where m.crew_id = $1 order by u.display_name",
      [request.params.id],
    );
    const statuses = await ctx.db.query<{ user_id: string; night: string; status: string; from_minute: number | null; to_minute: number | null; place: string }>(
      `select s.user_id, s.night, s.status, s.from_minute, s.to_minute, s.place from night_statuses s
       join crew_members m on m.user_id = s.user_id and m.crew_id = $1 where s.night between $2 and $3`,
      [request.params.id, tonight, last],
    );
    // N-01: a yes to one of the crew's parties is a plan for that night; what someone set by hand wins.
    const yeses = await ctx.db.query<{ user_id: string; party_id: string; name: string; starts_at: number }>(
      `select pm.user_id, p.id as party_id, p.name, p.starts_at from parties p join party_members pm on pm.party_id = p.id and pm.response = 'going' and pm.home_safe_at is null
       join crew_members m on m.user_id = pm.user_id and m.crew_id = p.crew_id
       where p.crew_id = $1 and p.kind = 'party' and p.starts_at between $2 and $3 and ${SEES_NIGHT("p", "$4")} order by p.starts_at`,
      [request.params.id, ctx.now() - DAY_MS, ctx.now() + (STATUS_DAYS_AHEAD + 1) * DAY_MS, user.id],
    );
    const boundary = await dayBoundaryOf(ctx.db, user.id);
    const planned = new Map(statuses.map((s) => [`${s.user_id} ${s.night}`, { ...s, party_id: null as string | null }]));
    for (const yes of yeses) {
      const night = nightOf(yes.starts_at, timeZone, boundary);
      const key = `${yes.user_id} ${night}`;
      if (night < tonight || night > last || planned.has(key)) continue;
      const [y, m, d] = night.split("-").map(Number) as [number, number, number];
      const minutes = Math.round((yes.starts_at + offsetMinutes(yes.starts_at, timeZone) * 60_000 - Date.UTC(y, m - 1, d)) / 60_000);
      planned.set(key, { user_id: yes.user_id, night, status: "going_out", from_minute: minutes, to_minute: null, place: yes.name, party_id: yes.party_id });
    }
    // Presence: each member decides who sees their "out tonight" (crew mates, friends only, or nobody).
    const shownStatuses = await filterByPresence(ctx, user.id, [...planned.values()]);
    const calls = await ctx.db.query<{ id: string; user_id: string; night: string; note: string; party_id: string | null; created_at: number }>(
      `select c.id, c.user_id, c.night, c.note, c.party_id, c.created_at from out_calls c
       join crew_members m on m.crew_id = c.crew_id and m.user_id = c.user_id
       where c.crew_id = $1 and c.night = $2 and c.user_id not in (select muted from mutes where muter = $3) order by c.created_at desc`,
      [request.params.id, tonight, user.id],
    );
    const replies = calls.length
      ? await ctx.db.query<{ call_id: string; user_id: string; reply: string }>(
          `select r.call_id, r.user_id, r.reply from out_call_replies r join crew_members m on m.crew_id = $2 and m.user_id = r.user_id
           where r.call_id = any($1::uuid[])`,
          [calls.map((c) => c.id), request.params.id],
        )
      : [];
    return {
      tonight,
      nights: Array.from({ length: STATUS_DAYS_AHEAD + 1 }, (_, i) => addDays(tonight, i)),
      members: members.map((m) => ({ userId: m.user_id, name: m.display_name })),
      statuses: shownStatuses.map((s) => ({ userId: s.user_id, night: s.night, status: s.status, fromMinute: s.from_minute, toMinute: s.to_minute, place: s.place, ...(s.party_id ? { partyId: s.party_id } : {}) })),
      calls: calls.map((c) => ({
        id: c.id,
        userId: c.user_id,
        note: c.note,
        partyId: c.party_id,
        at: c.created_at,
        replies: replies.filter((r) => r.call_id === c.id).map((r) => ({ userId: r.user_id, reply: r.reply })),
      })),
    };
  });

  /** N-03 "I'm going out, who's in?": sets my status and asks the crew in one tap. */
  app.post<{ Params: { id: string } }>("/v1/crews/:id/out-calls", async (request, reply) => {
    const user = requireUser(request);
    await assertCrewMember(ctx, request.params.id, user.id);
    // The phone sends its own id: the same one again is the same call, told once.
    const input = z.object({ id: z.string().uuid().optional(), note: z.string().trim().max(80).optional() }).parse(request.body ?? {});
    // COM-08: the note goes to the whole crew.
    await assertPublishable(ctx, user.id, [input.note]);
    const timeZone = await crewTimeZone(ctx.db, request.params.id);
    const tonight = nightOf(ctx.now(), timeZone, await dayBoundaryOf(ctx.db, user.id));
    const id = input.id ?? newId();
    const created = await ctx.db.query(
      "insert into out_calls (id, crew_id, user_id, night, note, created_at) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing returning id",
      [id, request.params.id, user.id, tonight, input.note ?? "", ctx.now()],
    );
    if (!created.length) {
      const mine = await ctx.db.query("select 1 from out_calls where id = $1 and user_id = $2 and crew_id = $3", [id, user.id, request.params.id]);
      if (!mine.length) throw new HttpError(409, "conflict");
      return reply.status(201).send({ id });
    }
    await ctx.db.query(
      `insert into night_statuses (user_id, night, status, updated_at) values ($1, $2, 'going_out', $3)
       on conflict (user_id, night) do update set status = 'going_out', updated_at = $3`,
      [user.id, tonight, ctx.now()],
    );
    const members = await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [request.params.id]);
    ctx.live.notify(members.map((m) => m.user_id), { type: "crew.changed", crewId: request.params.id });
    await notifyOutCall(ctx, request.params.id, id, user.id);
    return reply.status(201).send({ id });
  });

  app.post<{ Params: { id: string } }>("/v1/out-calls/:id/reply", async (request) => {
    const user = requireUser(request);
    const input = z.object({ reply: z.enum(["in", "maybe", "no"]) }).parse(request.body);
    const rows = await ctx.db.query<{ crew_id: string; night: string }>("select crew_id, night from out_calls where id = $1", [request.params.id]);
    const call = rows[0];
    if (!call) throw new HttpError(404, "not_found");
    await assertCrewMember(ctx, call.crew_id, user.id);
    const now = ctx.now();
    const earlier = (await ctx.db.query<{ at: number }>("select at from out_call_replies where call_id = $1 and user_id = $2", [request.params.id, user.id]))[0];
    await ctx.db.query(
      `insert into out_call_replies (call_id, user_id, reply, at) values ($1, $2, $3, $4)
       on conflict (call_id, user_id) do update set reply = $3, at = $4`,
      [request.params.id, user.id, input.reply, now],
    );
    const status = input.reply === "in" ? "going_out" : input.reply === "maybe" ? "maybe" : "home";
    // A changed answer also corrects the status my earlier answer to this call had set (same time on
    // both rows), unless I said yes to another call for the same night.
    await ctx.db.query(
      `insert into night_statuses (user_id, night, status, updated_at) values ($1, $2, $3, $4)
       on conflict (user_id, night) do update set status = $3, updated_at = $4
       where night_statuses.status = any($5::text[])
          or (night_statuses.updated_at = $6 and not exists (
            select 1 from out_call_replies r join out_calls c on c.id = r.call_id
            where r.user_id = $1 and c.night = $2 and r.reply = 'in' and c.id <> $7))`,
      [user.id, call.night, status, now, REPLACED_BY[input.reply], earlier?.at ?? null, request.params.id],
    );
    const members = await ctx.db.query<{ user_id: string }>("select user_id from crew_members where crew_id = $1", [call.crew_id]);
    ctx.live.notify(members.map((m) => m.user_id), { type: "crew.changed", crewId: call.crew_id });
    return { ok: true };
  });

  /** Links a call to the party it turned into (N-03 "turns into a party in one tap"). */
  app.post<{ Params: { id: string } }>("/v1/out-calls/:id/party", async (request) => {
    const user = requireUser(request);
    const input = z.object({ partyId: z.string().uuid() }).parse(request.body);
    const rows = await ctx.db.query<{ crew_id: string }>("select crew_id from out_calls where id = $1 and user_id = $2", [request.params.id, user.id]);
    if (!rows[0]) throw new HttpError(404, "not_found");
    // Only a party of the same crew: a call cannot sign people up to another crew's night.
    const party = await ctx.db.query("select 1 from parties where id = $1 and crew_id = $2", [input.partyId, rows[0].crew_id]);
    if (!party.length) throw new HttpError(404, "not_found");
    await ctx.db.query("update out_calls set party_id = $2 where id = $1", [request.params.id, input.partyId]);
    // Everyone who said "in" is already going.
    await ctx.db.query(
      `update party_members set response = 'going' where party_id = $1 and user_id in (select user_id from out_call_replies where call_id = $2 and reply = 'in')`,
      [input.partyId, request.params.id],
    );
    return { ok: true };
  });

  /** The alerts one SOS made, one per crew, in the same order every time, and the names of the people they reach. */
  const alertsOf = async (userId: string, requestId: string): Promise<{ ids: string[]; reached: string[] } | null> => {
    const rows = await ctx.db.query<{ id: string; crew_id: string; party_id: string | null }>("select id, crew_id, party_id from sos_alerts where user_id = $1 and request_id = $2 order by id", [userId, requestId]);
    if (!rows.length) return null;
    const reached = await Promise.all(rows.map((r) => reachedBy(ctx, userId, r.crew_id, r.party_id)));
    return { ids: rows.map((r) => r.id), reached: namesOf(reached.flat()) };
  };

  /**
   * N-28 SOS: alerts the crew and the guests of the party (or every crew) at once. The location, when
   * the user shares it, is sealed and goes to those people only. The phone sends its own id with it and
   * keeps retrying on a bad network: the same id from the same person is one alert per crew, told once.
   */
  app.post("/v1/sos", async (request, reply) => {
    const user = requireUser(request);
    const input = z
      .object({
        id: z.string().uuid().optional(),
        partyId: z.string().uuid().optional(),
        location: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number() }).optional(),
      })
      .parse(request.body ?? {});
    // A retry gets the first answer, even if the crews or the party changed since.
    if (input.id) {
      const sent = await alertsOf(user.id, input.id);
      if (sent) return reply.status(201).send(sent);
    }
    const targets = await sosTargets(ctx, user.id, input.partyId ?? null);
    // Nobody to tell is a refusal, never a success: every version of the app then offers the emergency number.
    if (!targets.length) throw new HttpError(409, "nobody_to_alert");
    // All the crews or none, so a retry never finds half of them alerted.
    const alerts = await ctx.db.transaction(async (tx) => {
      const created: { id: string; target: (typeof targets)[number] }[] = [];
      for (const target of targets) {
        const id = newId();
        const rows = await tx.query(
          `insert into sos_alerts (id, user_id, crew_id, party_id, sealed_location, created_at, request_id) values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (user_id, request_id, crew_id) do nothing returning id`,
          [id, user.id, target.crewId, target.partyId, input.location ? ctx.sealer.seal(input.location) : null, ctx.now(), input.id ?? null],
        );
        if (rows.length) created.push({ id, target });
      }
      return created;
    });
    for (const { id, target } of alerts) {
      const people = target.reached.map((r) => r.user_id);
      ctx.live.notify(people, { type: "crew.changed", crewId: target.crewId });
      await notifySos(ctx, people, { crewId: target.crewId, partyId: target.partyId, alertId: id, userId: user.id });
    }
    return reply.status(201).send(input.id ? await alertsOf(user.id, input.id) : { ids: alerts.map((a) => a.id), reached: namesOf(targets.flatMap((t) => t.reached)) });
  });

  /** Open SOS alerts of my crews, with the location when it was shared. */
  app.get("/v1/sos", async (request) => {
    const user = requireUser(request);
    // SEC-06: alerts only show for 12 hours, so their position is not kept longer either.
    await ctx.db.query("update sos_alerts set sealed_location = null where sealed_location is not null and created_at <= $1", [ctx.now() - 12 * 3_600_000]);
    const rows = await ctx.db.query<{ id: string; user_id: string; display_name: string; sealed_location: string | null; created_at: number }>(
      `select a.id, a.user_id, u.display_name, a.sealed_location, a.created_at from sos_alerts a join users u on u.id = a.user_id
       where a.resolved_at is null and ${REACHES_ME("$1")} and a.created_at > $2 order by a.created_at desc`,
      [user.id, ctx.now() - 12 * 3_600_000],
    );
    // N-28: my own open alerts, so the sender can call them off from any of their phones.
    const mine = await ctx.db.query<{ id: string; created_at: number }>(
      "select id, created_at from sos_alerts where user_id = $1 and resolved_at is null and created_at > $2 order by created_at desc",
      [user.id, ctx.now() - 12 * 3_600_000],
    );
    return {
      alerts: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        name: r.display_name,
        at: r.created_at,
        location: r.sealed_location ? ctx.sealer.open<{ lat: number; lng: number; accuracy: number }>(r.sealed_location) : null,
      })),
      mine: mine.map((r) => ({ id: r.id, at: r.created_at })),
    };
  });

  /** Sorted by someone in the crew, or called off by the sender (N-28). Every banner then goes. */
  app.post<{ Params: { id: string } }>("/v1/sos/:id/resolve", async (request) => {
    const user = requireUser(request);
    const rows = await ctx.db.query<{ crew_id: string; party_id: string | null; user_id: string }>(
      // SEC-06: the position goes as soon as the alert is over.
      `update sos_alerts a set resolved_at = $3, sealed_location = null
       where a.id = $1 and a.resolved_at is null and (a.user_id = $2 or ${REACHES_ME("$2")}) returning a.crew_id, a.party_id, a.user_id`,
      [request.params.id, user.id, ctx.now()],
    );
    const over = rows[0];
    if (over) {
      const people = await reachedBy(ctx, over.user_id, over.crew_id, over.party_id);
      ctx.live.notify([over.user_id, ...people.map((p) => p.user_id)], { type: "crew.changed", crewId: over.crew_id });
    }
    return { ok: true };
  });
}
