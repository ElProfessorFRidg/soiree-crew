import type { Context } from "./context";

/**
 * PROF-02, N-15: a drink is what holds alcohol, a 0.0 beer is not one. The strength is sealed, so each
 * row says it in clear; the kind stands in for the rows the server has not read again yet.
 */
export const holdsAlcohol = (table = "drinks") => `coalesce(${table}.alcoholic, ${table}.kind <> 'soft')`;

const BATCH = 500;

/** Rows logged before the column existed say whether they hold alcohol. Run once at start; a second run finds nothing. */
export async function readOlderDrinks(ctx: Context): Promise<number> {
  let read = 0;
  for (;;) {
    const rows = await ctx.db.query<{ id: string; sealed: string }>("select id, sealed from drinks where alcoholic is null and sealed <> '' limit $1", [BATCH]);
    if (!rows.length) return read;
    const holding = rows.filter((r) => ctx.sealer.open<{ abv: number }>(r.sealed).abv > 0).map((r) => r.id);
    // An edit that lands in between has set its own value: it stays.
    await ctx.db.query("update drinks set alcoholic = id = any($2::uuid[]) where id = any($1::uuid[]) and alcoholic is null", [rows.map((r) => r.id), holding]);
    read += rows.length;
  }
}
