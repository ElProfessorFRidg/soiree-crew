import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { Sealer } from "./crypto";
import { connectPglite, migrate, type Db } from "./db";
import { LiveHub } from "./live";

let db: Db;
let app: FastifyInstance;
let dir: string;
let clock = Date.UTC(2026, 10, 7, 21, 0);

beforeEach(async () => {
  clock = Date.UTC(2026, 10, 7, 21, 0);
  dir = mkdtempSync(join(tmpdir(), "crew-photos-"));
  db = await connectPglite();
  await migrate(db);
  app = await buildApp({ db, sealer: new Sealer(randomBytes(32).toString("base64")), live: new LiveHub(), now: () => clock, publicUrl: "https://crew.test", hashSecret: "s", uploadDir: dir });
});
afterEach(async () => {
  await app.close();
  await db.close();
});

type User = { id: string; auth: { authorization: string } };
async function account(username: string): Promise<User> {
  const body = (await app.inject({ method: "POST", url: "/v1/accounts", payload: { birthDate: "1990-01-01", username, displayName: username } })).json() as { user: { id: string }; token: string };
  return { id: body.user.id, auth: { authorization: `Bearer ${body.token}` } };
}
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400), Buffer.from([0xff, 0xd9])]).toString("base64");

describe("party album (N-21, O-84, QOL-09)", () => {
  it("keeps photos inside the party, behind links that expire", async () => {
    const [jade, malik, stranger] = (await Promise.all(["jade", "malik", "stranger"].map(account))) as [User, User, User];
    const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: jade.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: jade.auth })).json() as { code: string };
    await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: malik.auth });
    const partyId = randomUUID();
    await app.inject({ method: "POST", url: "/v1/parties", headers: jade.auth, payload: { id: partyId, crewId, name: "Samedi", mood: "party", kind: "party", startsAt: clock - 3_600_000, endsAt: clock + 3_600_000 } });
    await app.inject({ method: "POST", url: `/v1/parties/${partyId}/response`, headers: malik.auth, payload: { response: "going" } });

    const id = randomUUID();
    const up = await app.inject({ method: "POST", url: `/v1/parties/${partyId}/photos`, headers: jade.auth, payload: { id, data: JPEG, width: 1600, height: 1200 } });
    expect(up.statusCode).toBe(201);
    // Replayed upload: same answer, one photo.
    expect((await app.inject({ method: "POST", url: `/v1/parties/${partyId}/photos`, headers: jade.auth, payload: { id, data: JPEG, width: 1600, height: 1200 } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: `/v1/parties/${partyId}/photos`, headers: jade.auth, payload: { id: randomUUID(), data: Buffer.from("not a jpeg at all, just some text padding padding padding padding padding padding padding padding").toString("base64"), width: 10, height: 10 } })).statusCode).toBe(400);

    const list = (await app.inject({ method: "GET", url: `/v1/parties/${partyId}/photos`, headers: malik.auth })).json() as { photos: { id: string; url: string }[] };
    expect(list.photos).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: `/v1/parties/${partyId}/photos`, headers: stranger.auth })).statusCode).toBe(404);

    const path = new URL(list.photos[0]!.url).pathname + new URL(list.photos[0]!.url).search;
    const image = await app.inject({ method: "GET", url: path });
    expect(image.statusCode).toBe(200);
    expect(image.headers["content-type"]).toBe("image/jpeg");
    expect((await app.inject({ method: "GET", url: path.replace(/sig=[^&]+/, "sig=forged") })).statusCode).toBe(404);
    clock += 2 * 3_600_000;
    expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(404);

    expect((await app.inject({ method: "DELETE", url: `/v1/photos/${id}`, headers: malik.auth })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/photos/${id}`, headers: jade.auth })).statusCode).toBe(204);
    expect(existsSync(join(dir, `${id}.jpg`))).toBe(false);
  });
});

describe("photo files (QOL-09, O-04)", () => {
  const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400), Buffer.from([0xff, 0xd9])]);
  const file = (id: string) => join(dir, `${id}.jpg`);
  async function soloParty(user: User) {
    const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: user.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
    const partyId = randomUUID();
    await app.inject({ method: "POST", url: "/v1/parties", headers: user.auth, payload: { id: partyId, crewId, name: "Samedi", mood: "party", kind: "party", startsAt: clock - 3_600_000, endsAt: clock + 3_600_000 } });
    return (id: string, bytes: Buffer) =>
      app.inject({ method: "POST", url: `/v1/parties/${partyId}/photos`, headers: user.auth, payload: { id, data: bytes.toString("base64"), width: 1600, height: 1200 } });
  }
  async function profilePhoto(user: User, bytes: Buffer) {
    const { photoUrl } = (await app.inject({ method: "PUT", url: "/v1/me/photo", headers: user.auth, payload: { data: bytes.toString("base64") } })).json() as { photoUrl: string };
    return new URL(photoUrl).pathname.split("/").at(-1)!;
  }

  it("never writes over another photo, whichever kind it is, through a reused id", async () => {
    const [jade, malik] = (await Promise.all(["jade", "malik"].map(account))) as [User, User];
    const original = jpeg();
    const id = await profilePhoto(jade, original);
    const upload = await soloParty(malik);
    expect((await upload(id, jpeg())).statusCode).toBe(409);
    // Not even with the same bytes: that would let malik delete it afterwards.
    expect((await upload(id, original)).statusCode).toBe(409);
    expect(readFileSync(file(id)).equals(original)).toBe(true);
    expect(await db.query("select 1 from photos")).toHaveLength(0);
  });

  it("lets a retry finish when the file was written but its row was not", async () => {
    const jade = await account("jade");
    const upload = await soloParty(jade);
    const [id, bytes] = [randomUUID(), jpeg()];
    writeFileSync(file(id), bytes);
    expect((await upload(id, jpeg())).statusCode).toBe(409);
    expect((await upload(id, bytes)).statusCode).toBe(201);
    expect((await upload(id, bytes)).statusCode).toBe(200);
  });

  it("erases my party photos and leaves my profile photo alone (N-17)", async () => {
    const jade = await account("jade");
    const mine = await profilePhoto(jade, jpeg());
    const upload = await soloParty(jade);
    const id = randomUUID();
    expect((await upload(id, jpeg())).statusCode).toBe(201);
    expect((await app.inject({ method: "DELETE", url: "/v1/me/data/photos", headers: jade.auth })).statusCode).toBe(204);
    expect(existsSync(file(id))).toBe(false);
    expect(existsSync(file(mine))).toBe(true);
  });

  it("erases the photos of my reviews with the reviews (N-17, COM-02)", async () => {
    const jade = await account("jade");
    const mine = await profilePhoto(jade, jpeg());
    const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: jade.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
    const [venueId, reviewId, id] = [randomUUID(), randomUUID(), randomUUID()];
    await app.inject({ method: "POST", url: `/v1/crews/${crewId}/venues`, headers: jade.auth, payload: { id: venueId, name: "Le Zinc", kind: "bar", lat: 48.85, lng: 2.35 } });
    await db.query("insert into place_reviews (id, venue_id, user_id, ratings, audience, visited_at, created_at, updated_at) values ($1, $2, $3, '{}', 'public', $4, $4, $4)", [reviewId, venueId, jade.id, clock]);
    await db.query("insert into review_photos (id, review_id, user_id, width, height, bytes, created_at) values ($1, $2, $3, 1600, 1200, 400, $4)", [id, reviewId, jade.id, clock]);
    writeFileSync(file(id), jpeg());
    expect((await app.inject({ method: "DELETE", url: "/v1/me/data/reviews", headers: jade.auth })).statusCode).toBe(204);
    expect(await db.query("select 1 from review_photos")).toHaveLength(0);
    expect(existsSync(file(id))).toBe(false);
    expect(existsSync(file(mine))).toBe(true);
  });
});

describe("the profile photo and who sees it (O-04, PROF-02)", () => {
  const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(400), Buffer.from([0xff, 0xd9])]).toString("base64");
  const put = (user: User, payload: object) => app.inject({ method: "PUT", url: "/v1/me/photo", headers: user.auth, payload });
  const show = (user: User, shown: boolean) => app.inject({ method: "PATCH", url: "/v1/me/photo", headers: user.auth, payload: { shown } });
  const faceOf = async (viewer: User, id: string) => {
    const { crews } = (await app.inject({ method: "GET", url: "/v1/crews", headers: viewer.auth })).json() as { crews: { members: { id: string; photoUrl?: string }[] }[] };
    return crews.flatMap((c) => c.members).find((m) => m.id === id)?.photoUrl;
  };
  const onProfile = async (viewer: User, id: string) =>
    ((await app.inject({ method: "GET", url: `/v1/users/${id}/profile`, headers: viewer.auth })).json() as { sections: { identity?: { photoUrl?: string } } }).sections.identity?.photoUrl;
  async function together(owner: User, guest: User) {
    const crewId = ((await app.inject({ method: "POST", url: "/v1/crews", headers: owner.auth, payload: { name: "Crew" } })).json() as { crew: { id: string } }).crew.id;
    const { code } = (await app.inject({ method: "POST", url: `/v1/crews/${crewId}/invites`, headers: owner.auth, payload: {} })).json() as { code: string };
    await app.inject({ method: "POST", url: `/v1/invites/${code}/accept`, headers: guest.auth });
  }

  it("stays with its owner until they show it, then reaches the crew and nobody else", async () => {
    const [jade, malik, zoe] = (await Promise.all(["jade", "malik", "zoe"].map(account))) as [User, User, User];
    await together(jade, malik);
    expect((await show(jade, true)).statusCode).toBe(404);
    await put(jade, { data: jpeg() });
    expect(await faceOf(malik, jade.id)).toBeUndefined();
    expect(await onProfile(malik, jade.id)).toBeUndefined();
    expect(await onProfile(jade, jade.id)).toBeDefined();

    expect((await show(jade, true)).statusCode).toBe(200);
    const face = (await faceOf(malik, jade.id))!;
    const { pathname, search } = new URL(face);
    expect((await app.inject({ method: "GET", url: pathname + search })).statusCode).toBe(200);
    expect(await onProfile(malik, jade.id)).toBe(face);
    // The same link an hour later, so the phone keeps the picture it has.
    clock += 3_600_000;
    expect(await faceOf(malik, jade.id)).toBe(face);
    // A public identity opens the name to strangers, not the face.
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: jade.auth, payload: { preset: "public" } });
    expect(await onProfile(zoe, jade.id)).toBeUndefined();

    await show(jade, false);
    expect(await faceOf(malik, jade.id)).toBeUndefined();
  });

  it("follows the identity's audience and blocks", async () => {
    const [jade, malik] = (await Promise.all(["jade", "malik"].map(account))) as [User, User];
    await together(jade, malik);
    await put(jade, { data: jpeg(), shown: true });
    expect(await faceOf(malik, jade.id)).toBeDefined();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: jade.auth, payload: { audiences: { identity: "me" } } });
    expect(await faceOf(malik, jade.id)).toBeUndefined();
    await app.inject({ method: "PUT", url: "/v1/me/profile", headers: jade.auth, payload: { audiences: { identity: "crews" } } });
    expect(await faceOf(malik, jade.id)).toBeDefined();
    await app.inject({ method: "POST", url: `/v1/users/${malik.id}/block`, headers: jade.auth });
    expect(await faceOf(malik, jade.id)).toBeUndefined();
  });

  it("keeps the old promise when an older app sends a new photo", async () => {
    const [jade, malik] = (await Promise.all(["jade", "malik"].map(account))) as [User, User];
    await together(jade, malik);
    await put(jade, { data: jpeg() });
    expect(await faceOf(malik, jade.id)).toBeUndefined();
    expect(((await app.inject({ method: "GET", url: "/v1/me", headers: jade.auth })).json() as { photoShown: boolean }).photoShown).toBe(false);
  });
});
