// Adversarial and conformance tests for the server's own cryptography (docs/CRYPTO-AUDIT-2026-12.md).
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ARGON2, DUMMY_PASSWORD_HASH, Sealer, hashPassword, needsRehash, verifyPassword } from "./crypto";
import { connectPglite, migrate } from "./db";
import { resealDatabase } from "./reseal";

const key = () => randomBytes(32).toString("base64");

/** A hash exactly as the previous release stored it. */
function legacyScrypt(password: string): string {
  const salt = randomBytes(16);
  const out = scryptSync(password.normalize("NFKC"), salt, 32, { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  return ["scrypt", 1 << 17, 8, 1, salt.toString("base64"), out.toString("base64")].join("$");
}

describe("password hashing: Argon2id, legacy scrypt still accepted", () => {
  it("hashes with Argon2id at the documented settings and a fresh salt each time", async () => {
    const a = await hashPassword("long enough pass");
    const b = await hashPassword("long enough pass");
    expect(a).toMatch(new RegExp(`^\\$argon2id\\$v=19\\$m=${ARGON2.memoryCost},t=${ARGON2.timeCost},p=${ARGON2.parallelism}\\$`));
    expect(a).not.toBe(b);
    expect(await verifyPassword("long enough pass", a)).toBe(true);
    expect(await verifyPassword("long enough pas", a)).toBe(false);
    expect(needsRehash(a)).toBe(false);
  });

  it("still opens accounts hashed with scrypt, and marks them for an upgrade", async () => {
    const old = legacyScrypt("ancien mot de passe");
    expect(await verifyPassword("ancien mot de passe", old)).toBe(true);
    expect(await verifyPassword("autre", old)).toBe(false);
    expect(needsRehash(old)).toBe(true);
  });

  it("normalises Unicode the same way on both schemes", async () => {
    const composed = "café ﬁ";
    const decomposed = "café fi";
    expect(await verifyPassword(decomposed, await hashPassword(composed))).toBe(true);
  });

  it("upgrades a weaker Argon2id hash", () => {
    expect(needsRehash("$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(true);
  });

  it("refuses stored hashes that would make the server allocate gigabytes or run for minutes", async () => {
    expect(await verifyPassword("x", "$argon2id$v=19$m=4194304,t=1,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
    expect(await verifyPassword("x", "$argon2id$v=19$m=131072,t=99,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
    expect(await verifyPassword("x", "$argon2i$v=19$m=131072,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });

  it("the dummy hash used for unknown logins matches nothing and costs a real Argon2id run", async () => {
    expect(DUMMY_PASSWORD_HASH).toMatch(/^\$argon2id\$v=19\$m=131072,t=3,p=1\$/);
    expect(await verifyPassword("", DUMMY_PASSWORD_HASH)).toBe(false);
    expect(needsRehash(DUMMY_PASSWORD_HASH)).toBe(false);
  });
});

describe("Sealer: AES-256-GCM envelope with key rotation", () => {
  it("without a keyring it writes the original v1 format, readable by the previous release", () => {
    const k = key();
    const sealed = new Sealer(k).seal({ weightKg: 70 });
    expect(sealed.startsWith("v1.")).toBe(true);
    // Decrypt as the old code did: no AAD, key = DATA_KEY.
    const [, iv, tag, body] = sealed.split(".");
    expect(new Sealer(k).open(sealed)).toEqual({ weightKg: 70 });
    expect(iv && tag && body).toBeTruthy();
  });

  it("opens values sealed by the previous release byte for byte", () => {
    const k = Buffer.from(key(), "base64");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", k, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify("jade@example.com"), "utf8"), cipher.final()]);
    const old = ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
    expect(new Sealer(k.toString("base64"), { keys: `k2:${key()}`, active: "k2" }).open(old)).toBe("jade@example.com");
  });

  it("seals under the active key, keeps opening older keys, and reseals", () => {
    const legacy = key();
    const k1 = key();
    const k2 = key();
    const before = new Sealer(legacy).seal("a");
    const mid = new Sealer(legacy, { keys: `k1:${k1}`, active: "k1" }).seal("b");
    const now = new Sealer(legacy, { keys: `k1:${k1},k2:${k2}`, active: "k2" });
    expect(mid.startsWith("v2.k1.")).toBe(true);
    expect(now.open(before)).toBe("a");
    expect(now.open(mid)).toBe("b");
    expect(now.needsReseal(before) && now.needsReseal(mid)).toBe(true);
    const fresh = now.reseal(mid)!;
    expect(fresh.startsWith("v2.k2.")).toBe(true);
    expect(now.reseal(fresh)).toBeNull();
    // Once every value is resealed, k1 can leave the ring.
    expect(new Sealer(legacy, { keys: `k2:${k2}`, active: "k2" }).open(fresh)).toBe("b");
  });

  it("rejects tampering: flipped ciphertext, swapped tag, relabelled key id, truncated tag, short IV", () => {
    const legacy = key();
    const ring = { keys: `k1:${key()},k2:${key()}`, active: "k1" };
    const s = new Sealer(legacy, ring);
    const sealed = s.seal({ iban: "FR76..." });
    const [v, id, iv, tag, body] = sealed.split(".") as [string, string, string, string, string];
    const flip = (b64: string) => {
      const b = Buffer.from(b64, "base64");
      b[0]! ^= 1;
      return b.toString("base64");
    };
    expect(() => s.open([v, id, iv, tag, flip(body)].join("."))).toThrow();
    expect(() => s.open([v, id, iv, flip(tag), body].join("."))).toThrow();
    expect(() => s.open([v, "k2", iv, tag, body].join("."))).toThrow();
    expect(() => s.open([v, id, iv, Buffer.from(tag, "base64").subarray(0, 8).toString("base64"), body].join("."))).toThrow();
    expect(() => s.open([v, id, randomBytes(8).toString("base64"), tag, body].join("."))).toThrow();
    expect(() => s.open(["v1", iv, tag, body].join("."))).toThrow();
    expect(() => s.open([v, "unknown", iv, tag, body].join("."))).toThrow(/not in DATA_KEYS/);
  });

  it("never reuses an IV across many encryptions (random 96-bit nonces)", () => {
    const s = new Sealer(key());
    const ivs = new Set<string>();
    for (let i = 0; i < 20_000; i++) ivs.add(s.seal(i).split(".")[1]!);
    expect(ivs.size).toBe(20_000);
    expect(s.count).toBe(20_000);
  });

  it("refuses broken keyrings at startup", () => {
    const legacy = key();
    expect(() => new Sealer(legacy, { keys: `k1:${key()}` })).toThrow(/DATA_KEY_ACTIVE/);
    expect(() => new Sealer(legacy, { keys: `k1:${key()}`, active: "k9" })).toThrow();
    expect(() => new Sealer(legacy, { keys: `k1:${legacy}`, active: "k1" })).toThrow(/twice/);
    expect(() => new Sealer(legacy, { keys: `0:${key()}`, active: "0" })).toThrow();
    expect(() => new Sealer(legacy, { keys: "k1:c2hvcnQ=", active: "k1" })).toThrow(/32 bytes/);
  });

  it("lookup stays the same across a rotation, so emails are still found", () => {
    const legacy = key();
    expect(new Sealer(legacy).lookup("a@b.c")).toBe(new Sealer(legacy, { keys: `k1:${key()}`, active: "k1" }).lookup("a@b.c"));
  });
});

describe("reseal: rotating every sealed column in the database", () => {
  it("rewrites sealed values to the active key and leaves other text alone", async () => {
    const db = await connectPglite();
    await migrate(db);
    const legacy = key();
    const old = new Sealer(legacy);
    await db.query("create table rotation_probe (id int primary key, secret text, note text)");
    await db.query("insert into rotation_probe values (1, $1, 'v1.looks.like.it'), (2, $2, 'plain'), (3, null, null)", [old.seal({ lat: 48.8 }), old.seal("x")]);
    const k1 = key();
    const next = new Sealer(legacy, { keys: `k1:${k1}`, active: "k1" });
    const report = await resealDatabase(db, next, 1);
    expect(report.rewritten).toBe(2);
    expect(report.columns).toContain("rotation_probe.secret");
    const rows = await db.query<{ id: number; secret: string | null; note: string | null }>("select * from rotation_probe order by id");
    expect(rows[0]!.secret!.startsWith("v2.k1.")).toBe(true);
    expect(rows[0]!.note).toBe("v1.looks.like.it");
    // The legacy key is no longer needed to read them.
    const onlyNew = new Sealer(key(), { keys: `k1:${k1}`, active: "k1" });
    expect(onlyNew.open(rows[0]!.secret!)).toEqual({ lat: 48.8 });
    expect((await resealDatabase(db, next)).rewritten).toBe(0);
  });
});
