/**
 * Helpers for tests that use a real database. They use the local `macks_test`
 * database (or TEST_DATABASE_URL), never the one in DATABASE_URL.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { defaultSettings, type Settings } from "@/lib/settings";
import { setPretendTime } from "./clock";
import type { Sql } from "./db";
import { keyFor } from "./table-keys";

const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/macks_test";

let shared: Sql | undefined;

/** An empty database with the current schema, marked as a practice site. */
export async function testDb(): Promise<Sql> {
  if (!shared) {
    const address = new URL(url);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(address.hostname) ||
        !/^\/macks_(test|safety)$/.test(address.pathname) || address.search || url === process.env.DATABASE_URL) {
      throw new Error("Tests require a separate local macks_test or macks_safety database.");
    }
    shared = postgres(url, { prepare: false, max: 5, onnotice: () => {} });
    await shared.unsafe("drop schema public cascade; create schema public;");
    // scripts/migrate.mjs makes this table before it runs the files, and a file may refer to it.
    await shared.unsafe("create table schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const dir = path.join(process.cwd(), "db", "migrations");
    for (const name of (await readdir(dir)).filter((file) => file.endsWith(".sql")).sort()) {
      await shared.unsafe(await readFile(path.join(dir, name), "utf8"));
    }
  }
  await shared.unsafe(`
    truncate orders, order_items, closed_blocks, day_state, emails, activity, sessions, login_attempts, password_resets, staff, customers cascade;
    update settings set data = '{}'::jsonb, table_secret = 'test-table-secret';
    update practice_clock set enabled = true, pretend_time = null, set_at = null, running = true, speed = 1, sim = null;
  `);
  return shared;
}

/** The key a guest would have from scanning the code at this table (or "counter"). */
export const testTableKey = (place: string) => keyFor("test-table-secret", place);

export async function closeTestDb(): Promise<void> {
  await shared?.end();
  shared = undefined;
}

/** A Friday in the season. */
export const FRIDAY = "2027-07-09";
export const SATURDAY = "2027-07-10";

/** Opens the restaurant and stops the clock at a time on a busy Friday. */
export async function openAt(sql: Sql, minutes: number, changes: Partial<Settings> = {}, day = FRIDAY): Promise<void> {
  const settings: Settings = { ...defaultSettings, season: { ...defaultSettings.season, closed: false }, ...changes };
  await sql`update settings set data = ${sql.json(settings as never)}`;
  await setPretendTime(sql, day, minutes, false);
}

export const at = (hour: number, minute = 0) => hour * 60 + minute;
