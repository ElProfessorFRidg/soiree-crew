// Usage: DATA_KEY=... DATA_KEYS=... DATA_KEY_ACTIVE=... DATABASE_URL=... pnpm --filter server reseal
import { Sealer } from "./crypto";
import { connectPglite, connectPostgres } from "./db";
import { resealDatabase } from "./reseal";

const dataKey = process.env.DATA_KEY;
if (!dataKey) throw new Error("DATA_KEY is missing");
const sealer = new Sealer(dataKey, { keys: process.env.DATA_KEYS, active: process.env.DATA_KEY_ACTIVE });
const db = process.env.DATABASE_URL ? await connectPostgres(process.env.DATABASE_URL) : await connectPglite("./data");
const report = await resealDatabase(db, sealer);
console.log(`Resealed ${report.rewritten} values under key ${sealer.activeKeyId}, ${report.remaining} changed meanwhile (run again), ${report.skipped} not openable: ${report.columns.join(", ") || "none"}`);
// Exit 2 until a run finds nothing left to rewrite, so scripts can loop until an old key may be retired.
process.exit(report.rewritten || report.remaining ? 2 : 0);
