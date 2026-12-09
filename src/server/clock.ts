/**
 * What time it is at the restaurant.
 *
 * On the live site this is the real time. On the practice site staff can set
 * a pretend day and time, so a busy Friday night can be tried out on a quiet
 * Tuesday in December. A database is the practice one when its
 * `practice_clock.enabled` is true (set by `npm run seed:practice`).
 */

import { restaurantTime, RESTAURANT_TIME_ZONE, type RestaurantTime } from "@/lib/time";
import type { Db } from "./db";

export interface Now extends RestaurantTime {
  instant: Date;
  /** True on the practice site. */
  practice: boolean;
  /** True when the time is pretend. */
  pretend: boolean;
  /** False when a pretend clock is stopped. */
  running: boolean;
  /** Pretend minutes per real minute. */
  speed: number;
}

interface ClockRow {
  enabled: boolean;
  pretend_time: Date | null;
  set_at: Date | null;
  running: boolean;
  speed: number;
}

export async function now(sql: Db): Promise<Now> {
  const real = new Date();
  const [clock] = await sql<ClockRow[]>`select enabled, pretend_time, set_at, running, speed from practice_clock`;
  if (clock?.enabled && clock.pretend_time && clock.set_at) {
    const elapsed = clock.running ? (real.getTime() - clock.set_at.getTime()) * clock.speed : 0;
    const instant = new Date(clock.pretend_time.getTime() + Math.max(0, elapsed));
    return { ...restaurantTime(instant), instant, practice: true, pretend: true, running: clock.running, speed: clock.speed };
  }
  return { ...restaurantTime(real), instant: real, practice: Boolean(clock?.enabled), pretend: false, running: true, speed: 1 };
}

export async function isPractice(sql: Db): Promise<boolean> {
  const [clock] = await sql<{ enabled: boolean }[]>`select enabled from practice_clock`;
  return Boolean(clock?.enabled);
}

/** The moment a restaurant day and time of day happen. */
export function instantAt(day: string, minutes: number): Date {
  // Find the UTC offset in force at the restaurant on that day.
  const guess = new Date(`${day}T12:00:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone: RESTAURANT_TIME_ZONE }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  const offset = utc.getTime() - local.getTime();
  return new Date(Date.parse(`${day}T00:00:00Z`) + minutes * 60_000 + offset);
}

/** Practice site only: pretend it is this day and time. */
export async function setPretendTime(sql: Db, day: string, minutes: number, running = true, speed = 1): Promise<void> {
  await sql`
    update practice_clock
    set pretend_time = ${instantAt(day, minutes)}, set_at = now(), running = ${running}, speed = ${speed}
    where enabled`;
}

/** Practice site only: move the pretend clock forward. */
export async function advancePretendTime(sql: Db, minutes: number): Promise<void> {
  const current = await now(sql);
  if (!current.pretend) return;
  await sql`
    update practice_clock
    set pretend_time = ${new Date(current.instant.getTime() + minutes * 60_000)}, set_at = now()`;
}

/** Practice site only: stop or start the pretend clock, or change how fast it runs. */
export async function setPretendRunning(sql: Db, running: boolean, speed?: number): Promise<void> {
  const current = await now(sql);
  if (!current.pretend) return;
  await sql`
    update practice_clock
    set pretend_time = ${current.instant}, set_at = now(), running = ${running}, speed = ${speed ?? current.speed}`;
}

/** Practice site only: go back to the real time. */
export async function clearPretendTime(sql: Db): Promise<void> {
  await sql`update practice_clock set pretend_time = null, set_at = null, running = true, speed = 1`;
}
