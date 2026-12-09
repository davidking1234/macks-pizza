/**
 * The keys in the codes printed for the tables and the counter.
 *
 * A table's code opens `/t/b2?k=<key>`. The key is worked out from one secret
 * kept in the database, so an order can only be sent to a table by someone
 * who scanned that table's code, not by anyone who can guess the address.
 * Making new codes changes the secret, and every old code stops working.
 */

import { TABLES } from "@/lib/tables";
import type { Db } from "./db";
import { hashToken, newToken } from "./passwords";

export const COUNTER = "counter";

/** The key printed in the code for one table, worked out from the secret. */
export function keyFor(secret: string, place: string): string {
  return hashToken(`table:${secret}:${place}`).slice(0, 12);
}

async function secret(sql: Db): Promise<string> {
  const [row] = await sql<{ table_secret: string | null }[]>`select table_secret from settings`;
  if (row?.table_secret) return row.table_secret;
  // The first time, make one. If two requests do this at once, both read back the one that was kept.
  const [made] = await sql<{ table_secret: string }[]>`
    update settings set table_secret = coalesce(table_secret, ${newToken()}) returning table_secret`;
  return made.table_secret;
}

/** The key for every table and the counter, for printing the codes. */
export async function tableKeys(sql: Db): Promise<Record<string, string>> {
  const value = await secret(sql);
  return Object.fromEntries([...TABLES, COUNTER].map((place) => [place, keyFor(value, place)]));
}

/** Whether `key` is the one printed on the code for this table (or the counter). */
export async function tableKeyRight(sql: Db, place: string, key: unknown): Promise<boolean> {
  return typeof key === "string" && key.length > 0 && key === keyFor(await secret(sql), place);
}

/** Changes the secret: every code printed before this stops working. */
export async function renewTableKeys(sql: Db): Promise<Record<string, string>> {
  await sql`update settings set table_secret = ${newToken()}`;
  return tableKeys(sql);
}

export const scanAgain = "This code is out of date. Please scan the code on your table again, or order with our staff.";
