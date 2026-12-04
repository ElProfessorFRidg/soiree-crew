# ADR 0005: end-to-end encrypted messaging

Status: accepted, 2026-10-27.

## Context

MSG-02 asks for a vetted protocol and library, no home-made cryptography, forward secrecy, post-compromise security and keys per device. FEATURES.md already chose MLS (RFC 9420) for every conversation, one-to-one included, with OpenMLS as the default implementation and libsignal dropped (AGPL-3.0, unsupported outside Signal).

OpenMLS and mls-rs are Rust: shipping either means a native module cross-compiled for iOS and Android, kept in step with Expo upgrades, with no way to test it on this Windows machine. The app runs on Hermes, which has `crypto.getRandomValues` (through expo-crypto) but no WebCrypto.

A spike ran a full group (create, add, welcome, messages both ways, remove) with ts-mls and `crypto.subtle` removed. It failed only where @hpke/core and ts-mls reach for WebCrypto (HMAC, HKDF, AES-GCM, X25519, Ed25519).

## Decision

- MLS through **ts-mls 1.6.4** (MIT), a TypeScript implementation of RFC 9420, with its noble crypto provider. One ciphersuite, post-quantum since 2026-12-04 (see below): `MLS_256_XWING_AES256GCM_SHA512_MLDSA87`. Primitives come from @noble/curves, @noble/hashes, @noble/ciphers, @noble/post-quantum and @hpke/hybridkem-x-wing (MIT).
- `packages/mls/src/subtle.ts` adapts noble to the subset of `SubtleCrypto` the libraries call, installed only where `crypto.subtle` is missing (`installCrypto`). It implements no algorithm: it maps WebCrypto calls to noble functions. `subtle.test.ts` checks every operation against Node's own WebCrypto, both directions, and `group.test.ts` runs the protocol with no WebCrypto at all.
- Everything MLS lives behind `packages/mls/src/group.ts` (`ChatGroup`, key packages, safety numbers, sealed media and backups). Moving to OpenMLS later means replacing that file's internals, not the app.
- Each signed-in device is its own leaf with its own ML-DSA-87 signature key (multi-device by design). The leaf credential is `userId:deviceId`; the authentication service checks every leaf key against the server's device list, so a member cannot pose as another device. MSG-05 safety numbers are computed over those keys (Signal's numeric fingerprint, iterated SHA-512), so a server that swapped keys would show up.
- The server is only the delivery service (`apps/server/src/routes/chat.ts`): it orders commits per epoch (first wins, others get 409 and retry), routes welcomes and key packages, stores ciphertext with a time to live, and never holds a key that opens content. Membership comes from crews, parties and friendships; the group follows it through commits made by a member's phone.
- Media are encrypted on the phone with a fresh AES-256-GCM key per file; the key travels inside the MLS message. The optional history backup is sealed with AES-256-GCM under a recovery key only the user has (260 bits since 2026-12, see docs/CRYPTO-AUDIT-2026-12.md).
- Local state (group states, private keys, history) is sealed with a key kept in the Keychain / Keystore (expo-secure-store); AsyncStorage holds only ciphertext.

## Consequences

- MSG-02 holds today on iOS, Android and the web preview with no native code.
- ts-mls has not had a formal audit (its README says so). This is the main risk, recorded in SECURITY.md: an independent review of `packages/mls` and of ts-mls is needed before a public release, or a switch to OpenMLS behind the same interface.
- Pure-JS elliptic curves are slower than native ones: a full add-and-welcome takes a few hundred milliseconds in V8, more in Hermes. Fine for crews; to be measured on a low-end phone.
- Forward secrecy and post-compromise security come from MLS epochs: every membership change is a commit with a fresh path, and a device that opens a conversation renews its own leaf keys with an empty commit when the last renewal is older than a day.
- Shipping a crypto library changes the export answers: see docs/EXPORT_COMPLIANCE.md.

## Amendment 2026-12-04: post-quantum ciphersuite

Context: "harvest now, decrypt later". Chats stored as ciphertext today could be opened by a future quantum computer, which breaks X25519, Ed25519 and RSA (Shor). NIST published ML-KEM (FIPS 203) and ML-DSA (FIPS 204) in 2024 and plans to deprecate RSA and elliptic curves by 2030 and disallow them by 2035 (NIST IR 8547). Signal moved to PQXDH and then to its Triple Ratchet with ML-KEM (SPQR); the IETF MLS working group is standardising ML-KEM and hybrid suites (draft-ietf-mls-pq-ciphersuites). ts-mls 1.6.4 already ships those suites.

Decision: every device uses `MLS_256_XWING_AES256GCM_SHA512_MLDSA87` (code point 0x0057).
- Key exchange: X-Wing, a hybrid of ML-KEM-768 and X25519. An attacker has to break both, so a flaw found later in the young ML-KEM still leaves X25519, and a quantum computer still leaves ML-KEM.
- Signatures: ML-DSA-87 (NIST level 5). Not hybrid: ts-mls has no hybrid signature suite. Signatures only matter at the time of the attack (forging a member), not for recorded traffic, so this is the lower-risk half.
- Symmetric: AES-256-GCM and SHA-512 keep 128-bit security against Grover's algorithm.
- Media and backup keys were already AES-256-GCM.

Cost: an ML-DSA-87 public key is 2592 bytes and a signature 4627 bytes, so a key package is about 15 KB and every message carries a signature of about 4.6 KB. Fine for chat; the server limits were raised accordingly (signature key 2592 bytes, key package up to 32 KB of base64).

Limits: the code points come from IETF drafts that can still be renumbered, so a later ts-mls may need a migration; ts-mls and the post-quantum libraries have no formal audit (same risk as above). The app has had no public release, so old groups are not migrated: test devices and conversations created with the previous suite must be reset (reinstall the app, clear the chat tables of a test server).
