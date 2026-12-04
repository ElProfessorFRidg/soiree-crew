# Cryptographic audit, 2026-12

Scope: the code on branch `claude/relaxed-ritchie-aaqsxe` (server `apps/server`, app `apps/mobile`, MLS layer `packages/mls`). Threats considered: classical attackers, GPU/ASIC password cracking, quantum computers (Shor, Grover, harvest-now-decrypt-later), AI-assisted attackers, a compromised server or database, the network, the dependencies.

Method: every claim below points to code or to a test that runs in CI. Specs and ADRs were used only for context. Where something could not be checked from the audit sandbox, it says so.

A note on "AI-assisted" threats: AI does not weaken AES, ML-KEM or Argon2. It makes attackers faster at finding implementation bugs, writing phishing, and automating guessing. The answer is the same as for any attacker: vetted primitives, tests that try the attacks, rate limits, and no secret the user can be talked into reading out (see R1, R2).

## 1. Inventory (as found in the code)

| Use | Primitive and parameters | Where |
|---|---|---|
| Chats (MSG-02) | MLS RFC 9420 via ts-mls 1.6.4, suite 0x0057 `MLS_256_XWING_AES256GCM_SHA512_MLDSA87`: X-Wing (ML-KEM-768 + X25519), ML-DSA-87, AES-256-GCM, SHA-512 | `packages/mls/src/group.ts` |
| Key renewal | Empty commit with UpdatePath at least every 24 h | `apps/mobile/src/chat/engine.ts` `SELF_UPDATE_MS` |
| Safety numbers (MSG-05) | Signal numeric fingerprint, SHA-512 iterated 5200 times, 30 digits per person | `packages/mls/src/safety.ts` |
| Media (MSG-03) | AES-256-GCM, fresh 256-bit key and random 96-bit nonce per file | `packages/mls/src/sealed.ts` |
| History backup (MSG-08) | HKDF-SHA-256 of the recovery key, AES-256-GCM, AAD `SCB1` | `packages/mls/src/sealed.ts` |
| Local chat state (SEC-05) | AES-256-GCM, 256-bit key in Keychain/Keystore `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` | `packages/mls/src/sealed.ts`, `apps/mobile/src/chat/secure.ts` |
| Passwords (O-01) | Argon2id m=128 MiB, t=3, p=1 (new); scrypt N=2^17, r=8, p=1 (legacy, still verified) | `apps/server/src/crypto.ts` |
| Session tokens | 256-bit random, SHA-256 stored, 90-day idle expiry | `apps/server/src/crypto.ts`, `context.ts` |
| Sign-in transfer codes | 10 chars over 31 symbols (≈49.5 bits), rejection sampling, single use, 10 min | `apps/server/src/routes/accounts.ts` |
| Server data at rest (SEC-04) | AES-256-GCM envelope, keyring with rotation; HMAC-SHA-256 lookup index | `apps/server/src/crypto.ts` `Sealer` |
| Apple sign-in | JWT RS256 pinned, iss/aud/exp/nonce checked | `apps/server/src/appleAuth.ts` |
| Transport | TLS at Traefik; API sets HSTS, nosniff, no-referrer, frame DENY | deploy, `docs/KEY-ROTATION.md` |

## 2. Changes made by this audit

| # | Change | Proof |
|---|---|---|
| C1 | **Argon2id** replaces scrypt for new hashes. Old scrypt hashes still verify and are upgraded at the next sign-in (`needsRehash`). Stored Argon2 parameters are bounded (m ≤ 1 GiB, t ≤ 10, p ≤ 4) so a tampered row cannot exhaust the server. The dummy hash for unknown logins is now Argon2id too. Library: `@node-rs/argon2` 2.0.2 (Rust `argon2` crate). | `apps/server/src/cryptoHardening.test.ts` "password hashing", `account.test.ts` |
| C2 | **Key rotation for `DATA_KEY`**: keyring `DATA_KEYS` + `DATA_KEY_ACTIVE`, new format `v2.<id>.iv.tag.body` with the header as AES-GCM additional data (a value cannot be relabelled to another key), strict 96-bit IV and 128-bit tag checks, `reseal` tool that rewrites old values in every text/varchar column with compare-and-set and exits non-zero until nothing is left to rewrite. Without a keyring the server writes exactly the old `v1` format, so nothing changes until an operator rotates. | `cryptoHardening.test.ts` "Sealer", "reseal"; runbook `docs/KEY-ROTATION.md` |
| C3 | **Recovery keys of 260 bits** (13 groups of 4) for new backups. 160-bit keys made before still open their backups; `isLegacyRecoveryKey` tells them apart. | `packages/mls/src/adversarial.test.ts` "backup recovery keys" |
| C4 | **Key renewal proven, not assumed**: `ChatGroup.ownLeafKey()` exposes the leaf HPKE key, and tests show an empty commit replaces it every time and that the peer follows into the new epoch. | `adversarial.test.ts` "post-compromise security" |
| C5 | **Own-account device warning**: the app now remembers the signature keys of my own devices and shows the existing "new device signed in" warning when a roster lists one it has never seen. Before, the code skipped my own account entirely (`if (userId === me()) continue`), so a device added by a compromised server to my account was invisible to me. | `apps/mobile/src/chat/engine.ts` `noticeKeyChanges` |
| C6 | **Session token no longer leaves the phone**: Keychain `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, like the chat keys. Existing tokens are rewritten with the new setting at app start (same key and value; on failure the old item stays, so nobody is signed out). | `apps/mobile/src/server/session.ts` |
| C7 | **Adversarial MLS tests**: replay of messages and commits, bit flips, key substitution in the directory, identity theft with a forged key package, ciphersuite downgrade, removed-member lockout. The downgrade test builds a validly signed key package of the old classical suite and checks it is refused by the suite check itself. | `adversarial.test.ts` "attacks by the delivery server or the network" |
| C8 | **Conformance tests**: suite name, ML-DSA-87 public key 2592 bytes (FIPS 204), X-Wing public key 1216 bytes (ML-KEM-768 1184 + X25519 32), IV uniqueness over 20 000 seals, recovery key alphabet uniformity. | both new test files |

No new cryptographic primitive or construction was written. Every primitive comes from Node's OpenSSL, noble, @hpke or the Rust argon2 crate.

## 3. Benchmark: Argon2id vs scrypt

Server sandbox, 4 vCPU, Node 22, average of 5 runs after one warm-up (`@node-rs/argon2` 2.0.2, Node `crypto.scrypt`):

| Scheme | Memory | Time per hash |
|---|---|---|
| scrypt N=2^17 r=8 p=1 (before) | 128 MiB | 316 ms |
| Argon2id t=2 (OWASP floor) | 19 MiB | 11 ms |
| Argon2id t=3 | 64 MiB | 67 ms |
| Argon2id t=1 | 128 MiB | 70 ms |
| Argon2id t=2 | 128 MiB | 106 ms |
| **Argon2id t=3 (chosen)** | **128 MiB** | **147 ms** |
| Argon2id t=1 | 256 MiB | 138 ms |
| Argon2id t=2 | 256 MiB | 243 ms |

Decision: Argon2id 128 MiB, t=3, p=1.
- Same memory per hash as before. With 2 hashes at a time (`MAX_HASHES_AT_ONCE`), peak memory stays at 256 MiB, which the VPS already budgets.
- Half the latency of the old scrypt, with three passes over memory. That makes time-memory trade-offs on GPUs and ASICs harder than scrypt's single pass, and its data-independent first pass resists cache-timing side channels.
- 256 MiB, t=2 (243 ms) is the next step if the VPS has 1 GiB to spare. Raising `ARGON2` is enough: hashes upgrade at sign-in.
- Memory is the cost that hurts GPUs and ASICs. At 128 MiB a high-end GPU with 24 GiB runs at most about 190 guesses in parallel, versus millions for unsalted SHA-256. The rate limits (5 tries per login and address per 10 min, 100 per login) bound online guessing. Argon2 only matters after a database leak.

## 4. Findings

Severity: High = practical attack on confidentiality or account takeover; Medium = needs a strong position or yields partial impact; Low = hardening.

### Fixed

| Id | Severity | Finding | Fix |
|---|---|---|---|
| F1 | Medium | Recovery key of 160 bits: about 80 bits against Grover's search. The archive sits on the server, so it is exposed to harvest-now-decrypt-later. | C3 |
| F2 | Medium | One static `DATA_KEY`, no rotation, no way to retire a leaked key. | C2 |
| F3 | Medium | A device added to my own account by the server was never shown to me (`engine.ts`, self skipped). | C5 (warning). The full fix is R1. |
| F4 | Low | Session token stored with `AFTER_FIRST_UNLOCK`: could leave the phone in an encrypted device backup or migration. | C6 |
| F5 | Low | scrypt instead of Argon2id. Not broken, but Argon2id is the current recommendation (RFC 9106, OWASP). | C1 |
| F6 | Low | `Sealer.open` accepted any IV length and a truncated tag. Node rejects tags shorter than 4 bytes only; a 4-byte tag makes forgery attempts cheap. | C2 (exact 12-byte IV and 16-byte tag) |

### Verified as sound, with evidence

- **Downgrade**: one suite, hard-coded; key packages of another suite are refused before use (`group.ts` `readKeyPackage`; test "downgrade").
- **Replay**: MLS secret-tree keys are deleted after use; replayed messages and commits are refused (tests "replay", "an old commit replayed"). The server only accepts messages within `EPOCH_SLACK` of the current epoch.
- **Key substitution by the directory**: a key package signed by a key the directory does not list is refused, and a device cannot claim another device's identity (tests "key substitution", "identity theft").
- **Removed members** cannot read later messages (test "a removed device cannot read").
- **Nonces**: every AES-GCM key is either used once (one key per media file) or used with random 96-bit IVs from `crypto.getRandomValues` / `randomBytes` (server envelope, local state, backups: the backup key is the same for every backup under one recovery key, with a fresh IV each time). No counter, no fixed IV, no reuse found.
- **AES-GCM limits**: with random 96-bit IVs NIST caps a key at 2^32 encryptions. Server: one seal per write of a sensitive field, far below that; `Sealer.count` makes it observable and rotation (C2) resets it. MLS rekeys every epoch and message generation, so it sits far below the data limits of draft-irtf-cfrg-aead-limits.
- **Timing**: password and token checks use `timingSafeEqual` or compare hashes looked up by the database. Unknown logins run a dummy Argon2id. Sign-up already reveals whether an email or username is taken (409), so login timing reveals nothing new.
- **Randomness**: only `crypto.getRandomValues`, `randomBytes`, `randomInt`, `randomUUID` for secrets. `Math.random` only for UI choices and retry jitter.
- **Transfer codes**: 49.5 bits, unbiased, single use, 10 minutes, rate limited per address. Brute force is out of reach; the risk is phishing (R2).
- **Apple JWT**: algorithm pinned to RS256, key by `kid`, iss/aud/exp/nonce checked.
- **Push (MSG-04)**: no message content in push payloads; sender and conversation ids are metadata visible to the server and push provider.

## 5. Residual risks (not fixed, ranked)

**R1. High: the server is the only authority on device keys (no key transparency).** A compromised server or database can register a device it controls for any user (`chat.ts` `PUT /v1/chat/device`, directory and roster). Peers' apps add it automatically (`engine.ts` `reconcile`) and send it future welcomes. Today the victim's contacts see a "keys changed" notice and, since C5, the victim sees a "new device" warning on their own phones. Neither blocks the add.
Fix, in this order:
1. Cross-signing: a user's device list is signed by an existing device's ML-DSA-87 key; the first device is trust-on-first-use, every later device needs approval on an existing one (fixes R2 at the same time). Peers refuse devices outside a signed list.
2. Key transparency: an append-only log of device lists with inclusion and consistency proofs. There is no maintained JS/TS implementation; the realistic routes are facebook/akd (Rust, used by WhatsApp) compiled to WebAssembly, or an RFC 9162 log. The IETF keytrans drafts are not final. Both need an independent design review: they must not be written ad hoc.

**R2. High: a transfer code is a bearer credential.** `POST /v1/sessions/claim` issues a full session to whoever types the code, with no confirmation on the first phone (`accounts.ts`). A phished or shoulder-surfed code gives the account, and through R1, a chat device. Fix: approval on the first device before the session is issued, or a QR code that carries the new device's public key so the first device signs exactly that key (Signal's linking model). Needs screens, copy in 7 languages and the review chain, so it is left as a specced follow-up.

**R3. Medium: ciphersuite 0x0057 matches no current IETF draft.** draft-ietf-mls-pq-ciphersuites-06 (July 2026) lists ML-KEM-768+X25519 / ML-DSA-44, ML-KEM-768 / ML-DSA-65 and ML-KEM-1024 / ML-DSA-87 with SHA-384, all with code points still TBD; X-Wing (draft-connolly-cfrg-xwing-kem-11) has no RFC number. No PQ MLS suite is in the IANA registry yet, so no choice is "standard" today. 0x0057 stays: it is hybrid (safe if ML-KEM falls), and its primitives are FIPS 203/204. It is a private code point: there is no interoperability with other MLS clients, and a later ts-mls may renumber it. Plan: when a suite is registered by IANA and ts-mls ships it, migrate by adding the new suite next to the old one (key packages advertise both), not by a flag day.

**R4. Medium: keys in environment variables, no hardware KMS.** Whoever reads the container environment reads every `DATA_KEYS` entry. Rotation (C2) limits how long a leak lasts but does not prevent it. Fix: wrap the data keys with a KMS or HSM key (AWS KMS, GCP KMS, or a self-hosted Vault transit engine) so the VPS only holds wrapped keys.

**R5. Medium: ts-mls 1.6.4 has no audit, and 2.0.0 adds validation fixes 1.6.4 lacks** (updatePath node uniqueness, every member receives path ciphertext, unmerged-leaf range checks, groupId check on public messages). They are not labelled as security fixes, but they close gaps a malicious member could probe. The upgrade changes the API and some wire codecs, so it needs its own change with interop tests. The pure-JS noble primitives document no side-channel protection: a local attacker who can time operations on the phone (a malicious app on a rooted device) is out of scope for them.

**R6. Medium: hybrid PQ TLS not verified on the VPS.** The sandbox's proxy terminates TLS, so the negotiated group of the real server could not be observed. `docs/KEY-ROTATION.md` gives the Traefik setting and the check to run. Until then, a recorded TLS session could be decrypted later by a quantum computer. The chat content is end-to-end encrypted inside it with a PQ suite, but sign-in passwords, tokens and the health data on the API are not.

**R7. Medium: the server can drop, delay or reorder messages without detection.** MLS prevents forgery and replay, not suppression. Fix: a per-sender counter or previous-message hash inside the encrypted payload, with a gap notice.

**R8. Low: RSA in Apple and Google flows.** Sign in with Apple and FCM use RS256 because Apple and Google require it. A quantum forger could mint tokens in the future; that is for Apple and Google to migrate, and it does not expose stored data.

**R9. Low: WebSocket token in the query string** (`apps/mobile/src/server/connection.ts`). Fastify's own logs drop it; a proxy in front could log it. Fix: send it in the first frame.

**R10. Low: development dependencies.** `pnpm audit --prod` reports cross-spawn (critical/high, Windows only), minimatch (moderate) and node-forge (low), all in Expo's command-line tooling, none in the shipped app or server. Fix with an Expo upgrade or pnpm overrides, tested against a full native build.

**R11. Low: existing 160-bit recovery keys** keep their old strength until replaced (C3). The app can detect a legacy key (`isLegacyRecoveryKey`); offering a new key on the backup screen is a UI follow-up.

**R12. Low: pre-release suite change.** Groups and devices created before the switch to suite 0x0057 (ADR 0005 amendment) must be reset on test servers.

## 6. How to re-run

```
npx vitest run apps/server/src/cryptoHardening.test.ts packages/mls/src/adversarial.test.ts
pnpm -r typecheck
```

The benchmark script is not part of the repo: it is twenty lines comparing `crypto.scrypt` with `@node-rs/argon2` `hash` at the settings above.
