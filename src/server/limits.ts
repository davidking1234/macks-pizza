/**
 * Simple limits on how often one address may do something, to keep card
 * thieves from using the checkout to test stolen cards and scripts from
 * filling the database with accounts.
 */

import type { Db } from "./db";
import { ApiError } from "./errors";

/** Throws when this key has been noted `limit` times in the last `minutes`. */
export async function checkLimit(sql: Db, key: string, limit: number, minutes: number, message: string): Promise<void> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from login_attempts where key = ${key} and at > now() - make_interval(mins => ${minutes})`;
  if (row.count >= limit) throw new ApiError(429, message);
}

export async function noteAttempt(sql: Db, key: string): Promise<void> {
  await sql`insert into login_attempts (key) values (${key})`;
}
