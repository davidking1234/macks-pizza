/**
 * Opening hours, kept in step with Square in both directions.
 *
 * Square holds the shop's weekly hours (staff can edit them in the Square
 * app). The site keeps its own copy in the settings. Saving hours on the
 * site sends them to Square; hours changed in Square are copied to the site
 * the next time the site checks, at most every ten minutes.
 *
 * None of this does anything until a Square key is set.
 */

import type { OpenHours } from "@/lib/settings";
import { isPractice } from "./clock";
import type { Db } from "./db";
import { ApiError } from "./errors";
import { paymentMode, square, squareLocationId, type PaymentMode } from "./payments";
import { getSettings, updateSettings } from "./settings";

const squareDays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const CHECK_EVERY_MINUTES = 10;

interface SquarePeriod {
  day_of_week: string;
  start_local_time: string;
  end_local_time: string;
}

function toMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function toSquareTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;
}

/** Square's periods as our week, Sunday first. Split days become one span. */
export function fromSquarePeriods(periods: SquarePeriod[] | undefined): (OpenHours | null)[] {
  const week: (OpenHours | null)[] = Array(7).fill(null);
  for (const period of periods ?? []) {
    const day = squareDays.indexOf(period.day_of_week);
    if (day < 0) continue;
    const open = toMinutes(period.start_local_time);
    const close = toMinutes(period.end_local_time);
    if (!(close > open)) continue;
    const existing = week[day];
    week[day] = existing ? { open: Math.min(existing.open, open), close: Math.max(existing.close, close) } : { open, close };
  }
  return week;
}

export function toSquarePeriods(week: (OpenHours | null)[]): SquarePeriod[] {
  return week.flatMap((hours, day) =>
    hours ? [{ day_of_week: squareDays[day], start_local_time: toSquareTime(hours.open), end_local_time: toSquareTime(hours.close) }] : [],
  );
}

export function sameHours(a: (OpenHours | null)[], b: (OpenHours | null)[]): boolean {
  return a.length === b.length && a.every((hours, day) => (hours?.open ?? -1) === (b[day]?.open ?? -1) && (hours?.close ?? -1) === (b[day]?.close ?? -1));
}

async function squareMode(sql: Db): Promise<PaymentMode | null> {
  const mode = paymentMode(await isPractice(sql));
  return mode === "square" || mode === "square-sandbox" ? mode : null;
}

async function readSquareHours(mode: PaymentMode): Promise<(OpenHours | null)[]> {
  const id = await squareLocationId(mode);
  const data = await square<{ location?: { business_hours?: { periods?: SquarePeriod[] } } }>(mode, "GET", `/v2/locations/${id}`);
  return fromSquarePeriods(data.location?.business_hours?.periods);
}

async function writeSquareHours(mode: PaymentMode, week: (OpenHours | null)[]): Promise<void> {
  const id = await squareLocationId(mode);
  await square(mode, "PUT", `/v2/locations/${id}`, { location: { business_hours: { periods: toSquarePeriods(week) } } });
}

export interface SquareHoursState {
  connected: boolean;
  /** Square's hours, Sunday first. */
  hours?: (OpenHours | null)[];
  /** True when Square's hours and the site's are not the same. */
  differs?: boolean;
  message?: string;
}

export async function squareHoursState(sql: Db): Promise<SquareHoursState> {
  const mode = await squareMode(sql);
  if (!mode) return { connected: false, message: "Square is not connected yet." };
  try {
    const hours = await readSquareHours(mode);
    const settings = await getSettings(sql);
    return { connected: true, hours, differs: !sameHours(hours, settings.weeklyHours) };
  } catch {
    return { connected: false, message: "Square could not be reached just now." };
  }
}

/** Square and the site now agree (or have just been compared). */
async function markChecked(sql: Db): Promise<void> {
  await sql`
    update settings
    set data = jsonb_set(jsonb_set(data, '{squareHoursCheckedAt}', to_jsonb(now()::text)), '{squareHoursUnsent}', 'false')`;
}

/** Hours saved here did not reach Square: remember to send them, rather than letting Square's old ones win. */
async function markUnsent(sql: Db): Promise<void> {
  await sql`update settings set data = jsonb_set(data, '{squareHoursUnsent}', 'true')`;
}

/** Copies Square's hours to the site. */
export async function pullSquareHours(sql: Db): Promise<void> {
  const mode = await squareMode(sql);
  if (!mode) throw new ApiError(409, "Square is not connected yet.");
  await updateSettings(sql, { weeklyHours: await readSquareHours(mode) });
  await markChecked(sql);
}

/** Sends the site's hours to Square. */
export async function pushSquareHours(sql: Db): Promise<void> {
  const mode = await squareMode(sql);
  if (!mode) throw new ApiError(409, "Square is not connected yet.");
  await writeSquareHours(mode, (await getSettings(sql)).weeklyHours);
  await markChecked(sql);
}

/** After hours are saved on the site: send them on to Square, if connected. */
export async function pushSquareHoursIfConnected(sql: Db): Promise<{ sent: boolean; problem?: string }> {
  const mode = await squareMode(sql);
  if (!mode) return { sent: false };
  try {
    await writeSquareHours(mode, (await getSettings(sql)).weeklyHours);
    await markChecked(sql);
    return { sent: true };
  } catch {
    await markUnsent(sql);
    return { sent: false, problem: "Saved here, but Square could not be updated. Try 'Send to Square' in a minute." };
  }
}

/**
 * Picks up hours changed in Square. Safe to call often: it only asks Square
 * when the last check was more than ten minutes ago. Returns true when the
 * site's hours changed.
 */
export async function pullSquareHoursIfDue(sql: Db): Promise<boolean> {
  const mode = await squareMode(sql);
  if (!mode) return false;
  // Claim this check, so several requests arriving together ask Square once.
  const [claimed] = await sql`
    update settings set data = jsonb_set(data, '{squareHoursCheckedAt}', to_jsonb(now()::text))
    where coalesce(nullif(data->>'squareHoursCheckedAt', '')::timestamptz, 'epoch') < now() - make_interval(mins => ${CHECK_EVERY_MINUTES})
    returning id`;
  if (!claimed) return false;
  try {
    const settings = await getSettings(sql);
    if (settings.squareHoursUnsent) {
      // An earlier save here never reached Square: send it now instead of taking Square's old hours.
      await writeSquareHours(mode, settings.weeklyHours);
      await markChecked(sql);
      return false;
    }
    const hours = await readSquareHours(mode);
    // Square with no hours at all means they were never set there, not that the shop is shut all week.
    if (hours.every((day) => day === null)) return false;
    if (sameHours(hours, settings.weeklyHours)) return false;
    await updateSettings(sql, { weeklyHours: hours });
    await sql`insert into activity (actor, action) values ('Square', 'opening hours were changed in Square')`;
    return true;
  } catch (error) {
    console.error("Could not read hours from Square", error);
    return false;
  }
}
