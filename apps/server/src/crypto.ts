import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";

// Vetted primitives from Node's crypto module only (SEC-04, no home-made cryptography).

export function newId(): string {
  return randomUUID();
}

/** 256-bit random token, URL-safe. Only its hash is stored. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Short code typed or scanned on a second device: 10 characters from an unambiguous alphabet. */
export function newCode(length = 10): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  // Rejection sampling: bytes above the last full multiple of the alphabet would bias the code.
  const limit = 256 - (256 % alphabet.length);
  let code = "";
  while (code.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && code.length < length) code += alphabet[byte % alphabet.length];
    }
  }
  return code;
}

// Legacy scheme: OWASP's floor for scrypt (2^17, r 8, p 1), about 128 MiB per hash. Still verified, never produced.
const SCRYPT = { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

// Current scheme: Argon2id (RFC 9106) through @node-rs/argon2 (Rust argon2 crate). 128 MiB, 3 passes, 1 lane:
// same memory as the scrypt it replaces, above OWASP's floor (19 MiB, t 2), about 150 ms on the server
// (docs/CRYPTO-AUDIT-2026-12.md, benchmark). Raising these makes old hashes upgrade at the next sign-in.
export const ARGON2 = { memoryCost: 128 * 1024, timeCost: 3, parallelism: 1, outputLen: 32 } as const;
const ARGON2ID = 2;

// Each hash takes about 128 MiB: a few at a time, the rest wait, so a burst of sign-ins cannot
// exhaust the server's memory.
const MAX_HASHES_AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];

async function limited<T>(work: () => Promise<T>): Promise<T> {
  // A finished hash hands its slot straight to the next one waiting, so the count never overshoots.
  if (running >= MAX_HASHES_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

function scryptAsync(password: string, salt: Buffer, length: number, options: typeof SCRYPT): Promise<Buffer> {
  return limited(() => new Promise((resolve, reject) => scrypt(password, salt, length, options, (err, key) => (err ? reject(err) : resolve(key)))));
}

/** Reads m, t and p from a PHC string ($argon2id$v=19$m=...,t=...,p=...$salt$hash). */
function argon2Params(stored: string): { m: number; t: number; p: number } | null {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.exec(stored);
  return match ? { m: Number(match[1]), t: Number(match[2]), p: Number(match[3]) } : null;
}

/** True for every legacy scrypt hash and for Argon2id hashes made with weaker settings than today's. */
export function needsRehash(stored: string): boolean {
  const params = argon2Params(stored);
  if (!params) return true;
  return params.m < ARGON2.memoryCost || params.t < ARGON2.timeCost;
}

/** O-01: Argon2id with a random 16-byte salt, as a PHC string, so the parameters can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return limited(() => argon2Hash(password.normalize("NFKC"), { ...ARGON2, algorithm: ARGON2ID, salt }));
}

/** Accepts Argon2id hashes and the legacy scrypt ones, so no account is locked out by the change. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const normal = password.normalize("NFKC");
  if (stored.startsWith("$argon2id$")) {
    const params = argon2Params(stored);
    // Refuse settings that would let a stored row make the server allocate gigabytes.
    if (!params || params.m > 1024 * 1024 || params.t > 10 || params.p > 4) return false;
    return limited(() => argon2Verify(stored, normal)).catch(() => false);
  }
  const [kind, n, r, p, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !n || !r || !p || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await scryptAsync(normal, Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return timingSafeEqual(actual, expected);
}

/** A hash to compare against when no account matches, so both paths run the same Argon2id work. */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=131072,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/**
 * Application-level envelope for health data: AES-256-GCM (SEC-04).
 *
 * Key rotation (keyring): DATA_KEY is key "0" and keeps the original "v1.iv.tag.body" format, so every value
 * sealed before rotation still opens. With DATA_KEYS ("id:base64,id:base64") and DATA_KEY_ACTIVE, new values
 * use "v2.id.iv.tag.body" under the active key, with "v2.id" as additional data so a value cannot be
 * relabelled to another key. Old keys stay in the ring until `reseal` (tools) has rewritten every row.
 * Random 96-bit IVs: NIST SP 800-38D caps one key at 2^32 encryptions; `count` lets operators watch it.
 * lookup() and the location hash key always derive from DATA_KEY: they are indexes, not encryption.
 */
export class Sealer {
  private readonly legacy: Buffer;
  private readonly keys = new Map<string, Buffer>();
  private readonly active: string | null;
  /** Encryptions made by this process with the active key. */
  count = 0;

  constructor(base64Key: string, ring?: { keys?: string | undefined; active?: string | undefined }) {
    this.legacy = Sealer.parseKey(base64Key, "DATA_KEY");
    for (const entry of (ring?.keys ?? "").split(",").map((e) => e.trim()).filter(Boolean)) {
      const at = entry.indexOf(":");
      const id = entry.slice(0, at);
      if (at < 1 || !/^[A-Za-z0-9_-]{1,32}$/.test(id) || id === "0") throw new Error("DATA_KEYS entries are id:base64, id in [A-Za-z0-9_-], not 0");
      if (this.keys.has(id)) throw new Error(`DATA_KEYS has id ${id} twice`);
      this.keys.set(id, Sealer.parseKey(entry.slice(at + 1), `DATA_KEYS ${id}`));
    }
    const active = ring?.active?.trim() || null;
    if (active && !this.keys.has(active)) throw new Error("DATA_KEY_ACTIVE must name a key of DATA_KEYS");
    if (!active && this.keys.size) throw new Error("DATA_KEYS is set: DATA_KEY_ACTIVE must name the key that seals");
    const all = [this.legacy, ...this.keys.values()].map((k) => k.toString("hex"));
    if (new Set(all).size !== all.length) throw new Error("The same key appears twice in DATA_KEY / DATA_KEYS");
    this.active = active;
  }

  private static parseKey(base64: string, name: string): Buffer {
    const key = Buffer.from(base64, "base64");
    if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded`);
    return key;
  }

  /** The id of the key new values are sealed with ("0" is DATA_KEY). */
  get activeKeyId(): string {
    return this.active ?? "0";
  }

  seal(value: unknown): string {
    const iv = randomBytes(12);
    const plain = JSON.stringify(value);
    this.count += 1;
    if (!this.active) {
      const cipher = createCipheriv("aes-256-gcm", this.legacy, iv);
      const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
      return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
    }
    const header = `v2.${this.active}`;
    const cipher = createCipheriv("aes-256-gcm", this.keys.get(this.active)!, iv);
    cipher.setAAD(Buffer.from(header, "utf8"));
    const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [header, iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
  }

  /** True when a value is sealed under another key than the active one: `reseal` rewrites it. */
  needsReseal(sealed: string): boolean {
    const [version, id] = sealed.split(".");
    return this.active ? !(version === "v2" && id === this.active) : version !== "v1";
  }

  /** Opens and seals again under the active key; null when the value is current already. */
  reseal(sealed: string): string | null {
    return this.needsReseal(sealed) ? this.seal(this.open<unknown>(sealed)) : null;
  }

  /** Keyed hash for looking a value up (an email) without storing it in clear. */
  lookup(value: string): string {
    return createHmac("sha256", createHmac("sha256", this.legacy).update("lookup").digest()).update(value).digest("hex");
  }

  open<T>(sealed: string): T {
    const parts = sealed.split(".");
    let key: Buffer | undefined;
    let aad: string | null = null;
    let rest: string[];
    if (parts[0] === "v1" && parts.length === 4) {
      key = this.legacy;
      rest = parts.slice(1);
    } else if (parts[0] === "v2" && parts.length === 5) {
      key = this.keys.get(parts[1]!);
      if (!key) throw new Error("Sealed with a key that is not in DATA_KEYS");
      aad = `v2.${parts[1]}`;
      rest = parts.slice(2);
    } else throw new Error("Unknown sealed format");
    const [iv, tag, body] = rest as [string, string, string];
    const ivBytes = Buffer.from(iv, "base64");
    const tagBytes = Buffer.from(tag, "base64");
    // Exactly 96-bit IVs and full 128-bit tags: a shortened tag would make forgeries cheaper.
    if (ivBytes.length !== 12 || tagBytes.length !== 16) throw new Error("Malformed sealed value");
    const decipher = createDecipheriv("aes-256-gcm", key, ivBytes, { authTagLength: 16 });
    if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tagBytes);
    const plain = Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]);
    return JSON.parse(plain.toString("utf8")) as T;
  }
}
