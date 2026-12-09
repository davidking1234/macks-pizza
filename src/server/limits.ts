/**
 * Simple limits on how often one address may do something, to keep card
 * thieves from using the checkout to test stolen cards and scripts from
 * filling the database with accounts or the board with made-up orders.
 */

import type { Db } from "./db";
import { ApiError } from "./errors";

/**
 * Notes one go at something, then refuses if that makes more than `limit`
 * in the last `minutes`. The go is written down before it is counted, so
 * many requests sent at the same moment cannot slip past the limit.
 */
export async function countAttempt(sql: Db, key: string, limit: number, minutes: number, message: string): Promise<void> {
  await sql`insert into login_attempts (key) values (${key})`;
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from login_attempts where key = ${key} and at > now() - make_interval(mins => ${minutes})`;
  if (row.count > limit) throw new ApiError(429, message);
}
