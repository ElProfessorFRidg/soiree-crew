# Server key rotation (SEC-04)

`DATA_KEY` seals health data, locations, emails, push tokens and payment details with AES-256-GCM (`apps/server/src/crypto.ts`, `Sealer`). It is also the root of two indexes that must never change: the email lookup HMAC and the location-fix hash. So rotation adds keys next to it; it never replaces it.

## Rotate

1. Generate a key: `openssl rand -base64 32`. Pick an id (`[A-Za-z0-9_-]`, not `0`), for example the month: `2026-12`.
2. Set, keeping every older entry:
   - `DATA_KEYS=2026-12:<base64>` (later: `2026-12:<old>,2027-06:<new>`)
   - `DATA_KEY_ACTIVE=2026-12`
3. Redeploy. New values are sealed as `v2.2026-12...`; every older value still opens.
4. Rewrite the old values under the active key: `pnpm --filter @crew/server reseal` with the same environment and `DATABASE_URL`. It is idempotent, row by row (compare-and-set), and can run while the server is up. It prints how many values it rewrote.
5. Run it again until it exits with code 0 and reports `Resealed 0 values ..., 0 changed meanwhile`. Only then may a retired key leave `DATA_KEYS`. It scans every `text` and `varchar` column; a sealed value stored inside JSON would not be found, and none exists today (all sealed fields are text columns).

The server refuses to start with a broken keyring: a missing active key, a duplicate id or key, a key that is not 32 bytes.

## When

- At least every 12 months, and at once if a key may have leaked (old backups, a past admin, a leaked `.env`).
- Before a single key reaches 2^32 encryptions (NIST SP 800-38D, random 96-bit IVs). At today's volume this is decades away; `Sealer.count` counts encryptions per process if it needs watching.

## Limits

- Keys live in the environment of the VPS, not in a hardware KMS. Whoever can read the container environment can read every key. A managed KMS (or an HSM-backed envelope key) remains the target of SEC-04; see docs/CRYPTO-AUDIT-2026-12.md, R4.
- Rotation protects future data and lets old keys be destroyed. It does not protect data already copied by someone who held the old key.

# TLS: hybrid post-quantum key exchange

TLS ends at the reverse proxy (Traefik, run by Coolify), not in Node. Node 22 ships OpenSSL 3.0 and cannot negotiate a post-quantum group, which does not matter here.

- Traefik v3 built with Go 1.24 or later offers `X25519MLKEM768` (IANA 0x11EC) by default when `curvePreferences` is not set. Do not set `curvePreferences`, or if a TLS option must set it, list `X25519MLKEM768` first: `curvePreferences: [X25519MLKEM768, X25519, CurveP256]`. Older Traefik versions refuse the name; upgrade Traefik first.
- Minimum TLS 1.2, prefer 1.3 (SEC-03). Hybrid groups only exist in TLS 1.3.
- Clients: iOS 26+ (URLSession) offers X25519MLKEM768 by default; on Android it depends on the platform's Conscrypt/BoringSSL, so older phones fall back to X25519. Both are fine: the fallback is classical, not broken.
- Check from a machine with OpenSSL 3.5 or later: `openssl s_client -connect <host>:443 -groups X25519MLKEM768 </dev/null 2>&1 | grep -i "negotiated\|group"`, or on a Mac `nscurl --tls-diagnostics https://<host>`. This was not verified from the audit sandbox: its outbound proxy terminates TLS itself, so the result would describe the proxy, not the VPS.
