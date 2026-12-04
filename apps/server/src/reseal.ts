// SEC-04 key rotation: rewrites every value sealed under an old key with the active one, so the old key
// can then leave DATA_KEYS. Finds sealed values by their format in every text column, and only rewrites a
// value that opens with the keyring (AES-GCM authenticates it), so text that merely looks alike is left alone.
import type { Sealer } from "./crypto";
import type { Db } from "./db";

const SEALED = "^v[12]\\.[A-Za-z0-9_-]*\\.?[A-Za-z0-9+/=]+\\.[A-Za-z0-9+/=]+\\.[A-Za-z0-9+/=]*$";

export interface ResealReport {
  rewritten: number;
  skipped: number;
  /** Values still under a retired key after this run (changed meanwhile): run again until 0. */
  remaining: number;
  columns: string[];
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function resealDatabase(db: Db, sealer: Sealer, batch = 500): Promise<ResealReport> {
  const columns = await db.query<{ table_name: string; column_name: string }>(
    `select c.table_name, c.column_name from information_schema.columns c
       join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type in ('text', 'character varying')
      order by 1, 2`,
  );
  const report: ResealReport = { rewritten: 0, skipped: 0, remaining: 0, columns: [] };
  for (const { table_name: table, column_name: column } of columns) {
    const from = `${ident(table)}`;
    const col = ident(column);
    let touched = false;
    let after = "(0,0)";
    for (;;) {
      const rows = await db.query<{ id: string; value: string }>(
        `select ctid::text as id, ${col} as value from ${from} where ${col} ~ $1 and ctid > $2::tid order by ctid limit ${batch}`,
        [SEALED, after],
      );
      if (!rows.length) break;
      for (const row of rows) {
        after = row.id;
        let next: string | null;
        try {
          next = sealer.reseal(row.value);
        } catch {
          report.skipped += 1;
          continue;
        }
        if (!next) continue;
        // Compare-and-set: a row changed meanwhile by the app is left for the next run.
        const done = await db.query(`update ${from} set ${col} = $1 where ctid = $2::tid and ${col} = $3 returning 1`, [next, row.id, row.value]);
        if (done.length) {
          report.rewritten += 1;
          touched = true;
        } else report.remaining += 1;
      }
    }
    if (touched) report.columns.push(`${table}.${column}`);
  }
  return report;
}
