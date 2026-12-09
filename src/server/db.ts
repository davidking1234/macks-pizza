/**
 * The one connection to the database. Everything on the server that reads or
 * writes data goes through `db()`.
 *
 * DATABASE_URL is a plain Postgres address: the local database in
 * development and tests, Supabase on the practice and live sites.
 */

import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
/** Anything that can run a query: the connection or an open transaction. */
export type Db = Sql | Tx;

const holder = globalThis as unknown as { macksSql?: Sql };

export function db(): Sql {
  if (!holder.macksSql) {
    const url = databaseUrl();
    if (!url) throw new Error("DATABASE_URL is not set");
    holder.macksSql = postgres(url, {
      // Supabase's pooled connections do not support prepared statements.
      prepare: false,
      max: 5,
      idle_timeout: 20,
      onnotice: () => {},
    });
  }
  return holder.macksSql;
}

/** POSTGRES_URL is what Vercel's Supabase integration calls the same thing. */
function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

export function hasDatabase(): boolean {
  return Boolean(databaseUrl());
}
