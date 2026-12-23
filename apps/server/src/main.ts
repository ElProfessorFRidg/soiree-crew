import { createHash } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { aiProvider } from "./ai";
import { buildApp } from "./app";
import { readOlderDrinks } from "./alcohol";
import { sweepBosses } from "./bossSweep";
import type { Context } from "./context";
import { Sealer } from "./crypto";
import { connectPglite, connectPostgres, migrate } from "./db";
import { LiveHub } from "./live";
import { sweepLiveParties } from "./nightWatch";
import { startNotificationSweeper } from "./notifications/producers";
import { startActivityPushScheduler } from "./notifications/liveActivityScheduler";
import { appleAuthFromEnv } from "./appleAuth";
import { pushFromEnv } from "./notifications/push";
import { compatibilityRulesFromEnv } from "./apiCompatibility";

// Configuration comes from the environment only.
//   DATABASE_URL  postgres://... (falls back to an on-disk PGlite database in ./data for local use)
//   DATA_KEY      32 random bytes, base64: encrypts health data (openssl rand -base64 32)
//   PUBLIC_URL    https address phones use, for invite links
//   PORT          default 8787
//   UPLOAD_DIR    album photos, chat files and backups (default ./data/uploads; /data/uploads in the image)
//   TRUST_PROXY   "1" (one proxy hop, e.g. Coolify's Traefik) or "true"; unset when exposed directly
//   AI_PROVIDER, ANTHROPIC_API_KEY, AI_MODEL   optional, ADR 0004
//   SERVER_NAME, SERVER_DESCRIPTION, PUBLIC_SERVER=true   how the server presents itself (GET /v1/info)
//   API_COMPATIBILITY   optional per-endpoint JSON rules; no global minimum client version
//   WEB_APP_URL   optional HTTPS frontend origin for explicitly allowed public web fallbacks
//   DOWNLOADS_DIR   where deploy/android drops the APK it builds, served at /download/soiree-crew.apk
//   OPERATOR_USERNAMES   comma-separated usernames who review venue claims (COM-11)
//   SEASON_VARIANTS   optional JSON, {"2026-12": "games"} (TER-12)
//   APPLE_CLIENT_ID   optional, the bundle id Apple identity tokens are made for (default app.soireecrew.mobile)
//   APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY, APNS_TOPIC, APNS_PRODUCTION   optional, iOS push (O-38)
//   FCM_SERVICE_ACCOUNT, or FCM_PROJECT_ID + FCM_CLIENT_EMAIL + FCM_PRIVATE_KEY   optional, Android push (O-38)

const dataKey = process.env.DATA_KEY;
if (!dataKey) {
  console.error("DATA_KEY is missing. Generate one with: openssl rand -base64 32");
  process.exit(1);
}

const db = process.env.DATABASE_URL ? await connectPostgres(process.env.DATABASE_URL) : await connectPglite("./data");
await migrate(db);

const port = Number(process.env.PORT ?? 8787);

function trustProxy(value: string | undefined): boolean | number {
  if (!value || value === "false" || value === "0") return false;
  if (value === "true") return true;
  const hops = Number.parseInt(value, 10);
  return Number.isFinite(hops) && hops > 0 ? hops : false;
}
const push = pushFromEnv(process.env, (message) => console.error(message));
const context: Context = {
  db,
  push,
  apple: appleAuthFromEnv(process.env),
  apiCompatibility: compatibilityRulesFromEnv(process.env.API_COMPATIBILITY),
  ...(process.env.WEB_APP_URL ? { webAppUrl: process.env.WEB_APP_URL } : {}),
  sealer: new Sealer(dataKey),
  live: new LiveHub(),
  now: () => Date.now(),
  publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${port}`,
  hashSecret: createHash("sha256").update(`fix-hash:${dataKey}`).digest("hex"),
  uploadDir: process.env.UPLOAD_DIR ?? "./data/uploads",
  ai: aiProvider(),
  ...(process.env.DOWNLOADS_DIR ? { downloadsDir: process.env.DOWNLOADS_DIR } : {}),
  serverInfo: { name: process.env.SERVER_NAME ?? "", description: process.env.SERVER_DESCRIPTION ?? "", public: process.env.PUBLIC_SERVER === "true" },
  operators: [process.env.OPERATOR_IDS, process.env.OPERATOR_USERNAMES]
    .join(",")
    .split(",")
    .map((u) => u.trim().toLowerCase())
    .filter(Boolean),
  ...((process.env.SERVER_REVISION || process.env.SOURCE_COMMIT) ? { serverRevision: process.env.SERVER_REVISION || process.env.SOURCE_COMMIT! } : {}),
};
const app = await buildApp(context, { logger: true, trustProxy: trustProxy(process.env.TRUST_PROXY) });

await app.listen({ port, host: "0.0.0.0" });
app.log.info(`push: iOS ${push?.enabled("ios") ? "on" : "off"}, Android ${push?.enabled("android") ? "on" : "off"}`);
// PROF-02: older drinks say whether they hold alcohol. In the background: requests do not wait for it.
void readOlderDrinks(context)
  .then((read) => read && app.log.info({ read }, "older drinks read"))
  .catch((error: unknown) => app.log.error(error));
// N-25, N-29, O-41, QOL-20: notifications nobody's request causes.
const stopSweeper = startNotificationSweeper(context, (error) => app.log.error(error));
const stopActivityScheduler = startActivityPushScheduler(context, (error) => app.log.error(error), (event, details) => app.log.info({ event, ...details }, "ActivityKit scheduler"));

// N-29, N-36, O-88: once a minute the server looks over the live parties and tells the crews.
// TER-04: and over the check-ins that just started to count. One pass at a time: the first is longer.
let settling = false;
setInterval(() => {
  sweepLiveParties(context).catch((error: unknown) => app.log.error(error));
  if (settling) return;
  settling = true;
  void sweepBosses(context)
    .catch((error: unknown) => app.log.error(error))
    .finally(() => (settling = false));
}, 60_000).unref();

let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  stopSweeper();
  stopActivityScheduler();
  push?.close();
  // Open sockets (the live channel) can hold app.close() forever: give it 3 s, then close the database anyway.
  const grace = new Promise((resolve) => setTimeout(resolve, 3_000).unref());
  void Promise.race([app.close(), grace])
    .then(() => db.close())
    .finally(() => process.exit(0));
};
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, shutdown);

// Windows kills processes without a signal, which leaves the local PGlite files dirty.
// For local use only: creating data/.shutdown stops the server cleanly.
if (!process.env.DATABASE_URL) {
  setInterval(() => {
    if (!existsSync("./data/.shutdown")) return;
    rmSync("./data/.shutdown", { force: true });
    shutdown();
  }, 1_000).unref();
}
