import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { HttpError, requireUser, type Context } from "../context";
import { seenAlive } from "../partyLife";
import { assertCanPost } from "../posting";
import { RateLimiter } from "../ratelimit";
import { facesChanged } from "../faces";

const uuid = z.string().uuid();
/** Decoded size cap; the app sends about 300 KB once resized to 1600 px. */
const MAX_BYTES = 4 * 1024 * 1024;
const DAY_MS = 86_400_000;
const LINK_TTL_MS = 60 * 60_000;

export function photoDir(ctx: Context): string {
  const dir = ctx.uploadDir ?? "./data/uploads";
  mkdirSync(dir, { recursive: true });
  return dir;
}

export const photoPath = (ctx: Context, id: string) => join(photoDir(ctx), `${id}.jpg`);

function signature(ctx: Context, id: string, exp: number): string {
  return createHmac("sha256", ctx.hashSecret).update(`photo:${id}:${exp}`).digest("base64url");
}

/** A link to one photo that works for an hour: album photos shown elsewhere (N-22), review photos and moderation (COM-02, COM-08). */
export function signedPhotoUrl(ctx: Context, id: string): string {
  const exp = ctx.now() + LINK_TTL_MS;
  return `${ctx.publicUrl}/v1/photos/${id}?exp=${exp}&sig=${signature(ctx, id, exp)}`;
}

/** The same link all day, so phones keep the face they already have: it changes with the day or with the photo. */
export function stablePhotoUrl(ctx: Context, id: string): string {
  const exp = (Math.floor(ctx.now() / DAY_MS) + 2) * DAY_MS;
  return `${ctx.publicUrl}/v1/photos/${id}?exp=${exp}&sig=${signature(ctx, id, exp)}`;
}

/** Every photo of the app, whatever it is for: they share one folder, so one id is one photo across the three tables. */
const ANY_PHOTO = "select 1 from photos where id = $1 union all select 1 from review_photos where id = $1 union all select 1 from profile_photos where id = $1";

/**
 * QOL-09: checks and stores one JPEG sent as base64. Shared by the party album, review photos (COM-02)
 * and profile photos (O-04). Phones choose the ids, so a file already there is never written over.
 * Returns the decoded size.
 */
export async function storeJpeg(ctx: Context, id: string, data: string): Promise<number> {
  const bytes = Buffer.from(data, "base64");
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!jpeg) throw new HttpError(400, "not_jpeg");
  if (bytes.length > MAX_BYTES) throw new HttpError(413, "too_large");
  if ((await ctx.db.query(ANY_PHOTO, [id])).length) throw new HttpError(409, "conflict");
  const path = photoPath(ctx, id);
  try {
    await writeFile(path, bytes, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      // Half a file (a full disk) would refuse the retry.
      await unlink(path).catch(() => undefined);
      throw error;
    }
    // The same photo sent again after its row could not be saved is fine; another one is not.
    if (!bytes.equals(await readFile(path))) throw new HttpError(409, "conflict");
  }
  return bytes.length;
}

/** Members who may see a party's album: its crew members who said they were going. */
async function assertGoing(ctx: Context, partyId: string, userId: string): Promise<void> {
  const rows = await ctx.db.query<{ response: string | null }>(
    `select m.response from parties p join crew_members c on c.crew_id = p.crew_id and c.user_id = $2
     left join party_members m on m.party_id = p.id and m.user_id = $2 where p.id = $1`,
    [partyId, userId],
  );
  if (!rows[0]) throw new HttpError(404, "not_found");
  // Their crew knows the night exists: the reason can be said.
  if (rows[0].response !== "going") throw new HttpError(403, "not_going");
}

export function photoRoutes(app: FastifyInstance, ctx: Context): void {
  // A storage budget per account: a long night is a few dozen photos, not thousands.
  const uploads = new RateLimiter(200, 24 * 3_600_000, ctx.now);
  /**
   * QOL-09: the app resizes and re-encodes before sending, which also drops the
   * location in the photo's metadata. The server only accepts JPEG and checks it.
   */
  app.post<{ Params: { id: string } }>("/v1/parties/:id/photos", { bodyLimit: 8 * 1024 * 1024 }, async (request, reply) => {
    const user = requireUser(request);
    await assertGoing(ctx, request.params.id, user.id);
    await assertCanPost(ctx, user.id);
    uploads.check(user.id);
    const input = z
      .object({ id: uuid, data: z.string().min(100).max(7_000_000), width: z.number().int().min(1).max(8000), height: z.number().int().min(1).max(8000) })
      .parse(request.body);
    const existing = await ctx.db.query<{ user_id: string }>("select user_id from photos where id = $1", [input.id]);
    if (existing[0]) {
      if (existing[0].user_id !== user.id) throw new HttpError(409, "conflict");
      return reply.status(200).send({ id: input.id });
    }
    const bytes = await storeJpeg(ctx, input.id, input.data);
    await ctx.db.query("insert into photos (id, party_id, user_id, width, height, bytes, created_at) values ($1, $2, $3, $4, $5, $6, $7)", [
      input.id,
      request.params.id,
      user.id,
      input.width,
      input.height,
      bytes,
      ctx.now(),
    ]);
    await seenAlive(ctx, user.id);
    const members = await ctx.db.query<{ user_id: string }>("select user_id from party_members where party_id = $1 and response = 'going'", [request.params.id]);
    ctx.live.notify(members.map((m) => m.user_id), { type: "party.changed", partyId: request.params.id });
    return reply.status(201).send({ id: input.id });
  });

  /** O-04: the profile photo, one per account, replaced by sending another. Same JPEG checks and the same signed links as the album. */
  const profilePhotos = new RateLimiter(20, 24 * 3_600_000, ctx.now);
  app.put("/v1/me/photo", { bodyLimit: 8 * 1024 * 1024 }, async (request) => {
    const user = requireUser(request);
    profilePhotos.check(user.id);
    // An app that says nothing about it still promises that nobody else sees the photo.
    const input = z.object({ data: z.string().min(100).max(7_000_000), shown: z.boolean().optional() }).parse(request.body);
    const previous = (await ctx.db.query<{ id: string }>("select id from profile_photos where user_id = $1", [user.id]))[0];
    const id = randomUUID();
    const bytes = await storeJpeg(ctx, id, input.data);
    await ctx.db.query(
      `insert into profile_photos (user_id, id, bytes, updated_at, shown) values ($1, $2, $3, $4, $5)
       on conflict (user_id) do update set id = excluded.id, bytes = excluded.bytes, updated_at = excluded.updated_at, shown = excluded.shown`,
      [user.id, id, bytes, ctx.now(), input.shown ?? false],
    );
    await facesChanged(ctx, user.id);
    if (previous) await unlink(photoPath(ctx, previous.id)).catch(() => undefined);
    return { photoUrl: signedPhotoUrl(ctx, id) };
  });

  /** Shows my photo to my crew mates and friends, or takes it back. */
  app.patch("/v1/me/photo", async (request) => {
    const user = requireUser(request);
    const { shown } = z.object({ shown: z.boolean() }).parse(request.body);
    const rows = await ctx.db.query("update profile_photos set shown = $2 where user_id = $1 returning id", [user.id, shown]);
    if (!rows.length) throw new HttpError(404, "not_found");
    await facesChanged(ctx, user.id);
    return { shown };
  });

  app.delete("/v1/me/photo", async (request, reply) => {
    const user = requireUser(request);
    const rows = await ctx.db.query<{ id: string }>("delete from profile_photos where user_id = $1 returning id", [user.id]);
    if (rows[0]) {
      await unlink(photoPath(ctx, rows[0].id)).catch(() => undefined);
      await facesChanged(ctx, user.id);
    }
    return reply.status(204).send();
  });

  /** O-84: the album, with links that work for an hour and only for this album's members. */
  app.get<{ Params: { id: string } }>("/v1/parties/:id/photos", async (request) => {
    const user = requireUser(request);
    await assertGoing(ctx, request.params.id, user.id);
    const rows = await ctx.db.query<{ id: string; user_id: string; display_name: string; width: number; height: number; created_at: number; story_opt_out: boolean | null }>(
      `select p.id, p.user_id, u.display_name, p.width, p.height, p.created_at, pr.story_opt_out from photos p join users u on u.id = p.user_id
       left join profiles pr on pr.user_id = p.user_id
       where p.party_id = $1 order by p.created_at`,
      [request.params.id],
    );
    const exp = ctx.now() + LINK_TTL_MS;
    return {
      photos: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        name: r.display_name,
        width: r.width,
        height: r.height,
        at: r.created_at,
        // N-37: a photo by someone who said no to stories stays in the album, out of the strip.
        storyOk: !r.story_opt_out,
        url: `${ctx.publicUrl}/v1/photos/${r.id}?exp=${exp}&sig=${signature(ctx, r.id, exp)}`,
      })),
    };
  });

  /** Public route: the signature is the access check, so an <img> tag can load it. */
  app.get<{ Params: { id: string }; Querystring: { exp?: string; sig?: string } }>("/v1/photos/:id", async (request, reply) => {
    const id = uuid.parse(request.params.id);
    const exp = Number(request.query.exp);
    const sig = request.query.sig ?? "";
    const expected = signature(ctx, id, exp);
    const valid = Number.isFinite(exp) && exp > ctx.now() && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!valid) throw new HttpError(404, "not_found");
    const exists = await ctx.db.query(ANY_PHOTO, [id]);
    if (!exists.length) throw new HttpError(404, "not_found");
    const file = await readFile(photoPath(ctx, id)).catch(() => null);
    if (!file) throw new HttpError(404, "not_found");
    return reply.header("content-type", "image/jpeg").header("cache-control", `private, max-age=${Math.min(DAY_MS, exp - ctx.now()) / 1_000 | 0}`).send(file);
  });

  app.delete<{ Params: { id: string } }>("/v1/photos/:id", async (request, reply) => {
    const user = requireUser(request);
    const rows = await ctx.db.query<{ party_id: string }>("delete from photos where id = $1 and user_id = $2 returning party_id", [uuid.parse(request.params.id), user.id]);
    if (!rows[0]) throw new HttpError(404, "not_found");
    await unlink(photoPath(ctx, request.params.id)).catch(() => undefined);
    return reply.status(204).send();
  });
}
