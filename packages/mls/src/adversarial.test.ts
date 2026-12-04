import { webcrypto } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

// Adversarial and conformance tests for the MLS layer (docs/CRYPTO-AUDIT-2026-12.md). Same runtime as
// group.test.ts: no crypto.subtle, only getRandomValues and the noble shim, as on Hermes.
const random = webcrypto.getRandomValues.bind(webcrypto) as <T extends ArrayBufferView>(a: T) => T;
Object.defineProperty(globalThis, "crypto", { value: { getRandomValues: random }, configurable: true, writable: true });

type Mls = typeof import("./index");
let m: Mls;
beforeAll(async () => {
  const { installCrypto } = await import("./runtime");
  installCrypto(random);
  m = await import("./index");
});

const enc = (s: string) => new TextEncoder().encode(s);
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

async function device(userId: string, deviceId: string, keys: Map<string, Uint8Array>) {
  const signature = await m.newSignatureKeys();
  keys.set(`${userId}:${deviceId}`, signature.publicKey);
  const ref = { userId, deviceId };
  return { ref, signature, packages: await m.newKeyPackages(ref, signature, 3) };
}

async function pair() {
  const keys = new Map<string, Uint8Array>();
  const directory: import("./group").Directory = async (d) => keys.get(`${d.userId}:${d.deviceId}`);
  const alice = await device("alice", "a1", keys);
  const bob = await device("bob", "b1", keys);
  const created = await m.ChatGroup.create("conv", alice.packages[0]!, directory);
  const added = await created.commit({ add: [bob.packages[0]!.publicData] });
  const b = await m.ChatGroup.join(added.welcome!, bob.packages[0]!, directory);
  return { keys, directory, alice, bob, a: added.group, b };
}

describe("conformance: the ciphersuite and its primitives", () => {
  it("uses the hybrid post-quantum suite: X-Wing KEM, ML-DSA-87, AES-256-GCM, SHA-512", async () => {
    expect(m.CIPHERSUITE).toBe("MLS_256_XWING_AES256GCM_SHA512_MLDSA87");
    const keys = await m.newSignatureKeys();
    // FIPS 204 ML-DSA-87 sizes: public key 2592 bytes, private key 4896 bytes (or a 32-byte seed).
    expect(keys.publicKey.length).toBe(2592);
    const { a } = await pair();
    // X-Wing public key: ML-KEM-768 (1184 bytes) + X25519 (32 bytes) = 1216 bytes.
    expect(a.ownLeafKey().length).toBe(1216);
  });
});

describe("post-compromise security: key renewal really rotates the leaf keys", () => {
  it("an empty commit (the 24 h self-update) replaces this device's HPKE key, and the peer follows", async () => {
    let { a, b } = await pair();
    const before = b64(a.ownLeafKey());
    const renewal = await a.commit();
    a = renewal.group;
    expect(b64(a.ownLeafKey())).not.toBe(before);
    expect(a.epoch).toBe(2);
    const seen = await b.process(renewal.commit);
    expect(seen.kind).toBe("commit");
    b = seen.group;
    expect(b.epoch).toBe(2);
    const aliceAtBob = b.members().find((x) => x.deviceId === "a1")!;
    expect(aliceAtBob).toBeDefined();
    // Messages still flow in the new epoch.
    const sent = await a.encrypt(enc("after renewal"));
    const got = await b.process(sent.message);
    expect(got.kind).toBe("application");
  });

  it("each renewal produces a key never seen before", async () => {
    let { a } = await pair();
    const seen = new Set([b64(a.ownLeafKey())]);
    for (let i = 0; i < 3; i++) {
      a = (await a.commit()).group;
      seen.add(b64(a.ownLeafKey()));
    }
    expect(seen.size).toBe(4);
  });
});

describe("attacks by the delivery server or the network", () => {
  it("replay: the same application message is refused the second time", async () => {
    let { a, b } = await pair();
    const sent = await a.encrypt(enc("once"));
    a = sent.group;
    const first = await b.process(sent.message);
    expect(first.kind).toBe("application");
    await expect(first.group.process(sent.message)).rejects.toThrow();
  });

  it("tampering: a flipped byte anywhere in the ciphertext is refused", async () => {
    const { a, b } = await pair();
    const sent = await a.encrypt(enc("intact"));
    const bytes = Buffer.from(sent.message, "base64");
    for (const at of [bytes.length - 1, bytes.length - 20, Math.floor(bytes.length / 2)]) {
      const copy = Buffer.from(bytes);
      copy[at]! ^= 0x01;
      await expect(b.process(copy.toString("base64"))).rejects.toThrow();
    }
  });

  it("an old commit replayed after the group moved on is refused", async () => {
    let { a, b } = await pair();
    const first = await a.commit();
    a = first.group;
    b = (await b.process(first.commit)).group;
    await expect(b.process(first.commit)).rejects.toThrow();
  });

  it("key substitution: a key package signed by a key the directory does not list is refused", async () => {
    const { a, keys } = await pair();
    const mallory = await device("carol", "c1", keys);
    // The server swaps Carol's directory entry after she published her packages.
    keys.set("carol:c1", (await m.newSignatureKeys()).publicKey);
    await expect(a.commit({ add: [mallory.packages[0]!.publicData] })).rejects.toThrow();
  });

  it("identity theft: a device cannot present another device's identity with its own key", async () => {
    const { a, keys } = await pair();
    const evil = await device("eve", "e1", keys);
    // Eve publishes packages claiming to be bob:b2 but signed with her own key.
    const forged = await m.newKeyPackages({ userId: "bob", deviceId: "b2" }, evil.signature, 1);
    await expect(a.commit({ add: [forged[0]!.publicData] })).rejects.toThrow();
  });

  it("downgrade: a validly signed key package of the old classical suite is refused by the suite check", async () => {
    const ts = await import("ts-mls");
    const classical = await ts.getCiphersuiteImpl(ts.getCiphersuiteFromName("MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519"), ts.nobleCryptoProvider);
    const { publicPackage } = await ts.generateKeyPackage(
      { credentialType: "basic", identity: enc("bob:b9") },
      ts.defaultCapabilities(),
      ts.defaultLifetime,
      [],
      classical,
    );
    const data = b64(ts.encodeMlsMessage({ version: "mls10", wireformat: "mls_key_package", keyPackage: publicPackage }));
    await expect(m.readKeyPackage(data)).rejects.toThrow(/Wrong ciphersuite/);
  });

  it("downgrade: a mangled suite id or a truncated package never reaches use", async () => {
    const { bob } = await pair();
    const bytes = Buffer.from(bob.packages[0]!.publicData, "base64");
    // Byte 7 is the low byte of the KeyPackage cipher_suite (after wire version, wire format, KeyPackage version).
    expect(bytes.readUInt16BE(6)).toBe(0x0057);
    const downgraded = Buffer.from(bytes);
    downgraded[7] = 0x01;
    await expect(m.readKeyPackage(downgraded.toString("base64"))).rejects.toThrow();
    await expect(m.readKeyPackage(Buffer.from(bytes.subarray(0, 100)).toString("base64"))).rejects.toThrow();
  });

  it("a removed device cannot read what is sent after its removal", async () => {
    const keys = new Map<string, Uint8Array>();
    const directory: import("./group").Directory = async (d) => keys.get(`${d.userId}:${d.deviceId}`);
    const alice = await device("alice", "a1", keys);
    const bob = await device("bob", "b1", keys);
    const carol = await device("carol", "c1", keys);
    let a = (await m.ChatGroup.create("g", alice.packages[0]!, directory)).commit({ add: [bob.packages[0]!.publicData, carol.packages[0]!.publicData] });
    const added = await a;
    let ga = added.group;
    let gb = await m.ChatGroup.join(added.welcome!, bob.packages[0]!, directory);
    const gc = await m.ChatGroup.join(added.welcome!, carol.packages[0]!, directory);
    const bobLeaf = ga.members().find((x) => x.deviceId === "b1")!.leaf;
    const removal = await ga.commit({ removeLeaves: [bobLeaf] });
    ga = removal.group;
    gb = (await gb.process(removal.commit)).group;
    expect(gb.active).toBe(false);
    const secret = await ga.encrypt(enc("après le départ de Bob"));
    await expect(gb.process(secret.message)).rejects.toThrow();
    const atCarol = await gc.process(removal.commit);
    const read = await atCarol.group.process(secret.message);
    expect(read.kind).toBe("application");
  });
});

describe("backup recovery keys", () => {
  it("new keys carry 260 bits; the 160-bit keys of earlier releases still open their backups", () => {
    const key = m.newRecoveryKey();
    expect(key.replace(/-/g, "")).toHaveLength(52);
    expect(m.isLegacyRecoveryKey(key)).toBe(false);
    const legacy = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV-WXYZ";
    expect(m.isLegacyRecoveryKey(legacy)).toBe(true);
    const sealed = m.sealBackup(enc("vieil historique"), legacy);
    expect(new TextDecoder().decode(m.openBackup(sealed, legacy.toLowerCase()))).toBe("vieil historique");
    expect(m.normaliseRecoveryKey(key + "A")).toBeNull();
  });

  it("keys are uniformly random over the alphabet (no stuck bits)", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 400; i++) for (const c of m.newRecoveryKey().replace(/-/g, "")) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect(counts.size).toBe(32);
    const expected = (400 * 52) / 32;
    for (const n of counts.values()) expect(Math.abs(n - expected)).toBeLessThan(expected * 0.25);
  });

  it("a backup cannot be truncated, extended or opened with the wrong key", () => {
    const key = m.newRecoveryKey();
    const sealed = m.sealBackup(enc("x".repeat(100)), key);
    expect(() => m.openBackup(sealed.subarray(0, sealed.length - 1), key)).toThrow();
    expect(() => m.openBackup(new Uint8Array([...sealed, 0]), key)).toThrow();
    expect(() => m.openBackup(sealed, m.newRecoveryKey())).toThrow();
  });
});
