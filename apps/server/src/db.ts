import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { databaseCall, classifyDatabaseFailure } from "./databaseErrors";

/** The one database surface the server uses: parameterised SQL with $1 placeholders. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  /** Runs `work` in a transaction; a thrown error rolls it back. */
  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

export const migrationNames = () => readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith(".sql")).sort();

export async function migrate(db: Db): Promise<void> {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at bigint not null)");
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((row) => row.name));
  const files = migrationNames();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    await db.transaction(async (tx) => {
      for (const statement of splitStatements(sql)) await tx.query(statement);
      await tx.query("insert into schema_migrations (name, applied_at) values ($1, $2)", [file, Date.now()]);
    });
  }
}

function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
}

/** PostgreSQL in production. */
export async function connectPostgres(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  // bigint columns hold millisecond timestamps, well inside Number's safe range.
  pg.types.setTypeParser(20, (value: string) => Number(value));
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Without a listener, a connection the database drops (a restart, a failover) stops the whole process.
  // The pool replaces it; a query in flight still fails on its own.
  const connectionLost = (error: Error) => console.error(`Database connection lost: ${error.message}`);
  pool.on("error", connectionLost);

  const wrap = (run: (sql: string, params?: readonly unknown[]) => Promise<{ rows: unknown[] }>): Db => ({
    async query<T>(sql: string, params?: readonly unknown[]) {
      return (await databaseCall(() => run(sql, params))).rows as T[];
    },
    transaction: async () => {
      throw new Error("Nested transactions are not supported");
    },
    close: async () => undefined,
  });

  return {
    async query<T>(sql: string, params?: readonly unknown[]) {
      return (await databaseCall(() => pool.query(sql, params as unknown[]))).rows as T[];
    },
    async transaction<T>(work: (tx: Db) => Promise<T>) {
      const client = await databaseCall(() => pool.connect());
      // The pool only listens to idle connections, not to one that is lent out.
      client.on("error", connectionLost);
      try {
        await client.query("begin");
        const result = await work(wrap((sql, params) => client.query(sql, params as unknown[])));
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw classifyDatabaseFailure(error);
      } finally {
        client.off("error", connectionLost);
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** PostgreSQL compiled to WebAssembly: same SQL, no daemon. Used by tests and local development. */
export async function connectPglite(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pglite = dataDir ? new PGlite(dataDir) : new PGlite();
  const normalise = (rows: Record<string, unknown>[]) =>
    rows.map((row) => {
      for (const key of Object.keys(row)) if (typeof row[key] === "bigint") row[key] = Number(row[key]);
      return row;
    });
  return {
    async query<T>(sql: string, params?: readonly unknown[]) {
      const result = await databaseCall(() => pglite.query<Record<string, unknown>>(sql, params as unknown[]));
      return normalise(result.rows) as T[];
    },
    async transaction<T>(work: (tx: Db) => Promise<T>) {
      // PGlite runs one transaction at a time and makes the others wait.
      try {
        return await pglite.transaction(async (tx) => {
          const scoped: Db = {
            async query<R>(sql: string, params?: readonly unknown[]) {
              const result = await databaseCall(() => tx.query<Record<string, unknown>>(sql, params as unknown[]));
              return normalise(result.rows) as R[];
            },
            transaction: (inner) => inner(scoped),
            close: async () => undefined,
          };
          return work(scoped);
        });
      } catch (error) {
        throw classifyDatabaseFailure(error);
      }
    },
    close: () => pglite.close(),
  };
}
