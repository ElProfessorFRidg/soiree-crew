// The server behind the CI pictures: the app's own routes and migrations (apps/server), with a database in memory
// and a clock set by the parent process (take-screens.mjs). Nothing is written to disk but uploads, in a temp folder.
import crypto from "node:crypto";
import { mkdtempSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../apps/server/src/app.ts";
import { Sealer } from "../../apps/server/src/crypto.ts";
import { connectPglite, migrate } from "../../apps/server/src/db.ts";
import { LiveHub } from "../../apps/server/src/live.ts";
import { RateLimiter, TokenBucket } from "../../apps/server/src/ratelimit.ts";
import { idsFrom } from "./seed-screens.mjs";

// The pictures open many phones of the same person at once: limits made for one phone would empty the screens.
for (const limit of [RateLimiter, TokenBucket]) limit.prototype.check = () => undefined;

// The same ids every time: the colours of the avatars come from them.
crypto.randomUUID = idsFrom("server");
syncBuiltinESMExports();

let clock = Number(process.argv[2]);
const db = await connectPglite();
await migrate(db);
const app = await buildApp({
  db,
  sealer: new Sealer(crypto.randomBytes(32).toString("base64")),
  live: new LiveHub(),
  now: () => clock,
  publicUrl: "https://crew.example",
  hashSecret: "pictures",
  uploadDir: mkdtempSync(join(tmpdir(), "crew-screens-")),
});
process.on("message", (at) => {
  clock = at;
  process.send({ clock });
});
process.on("disconnect", () => process.exit(0));
process.send({ url: await app.listen({ port: 0, host: "127.0.0.1" }) });
