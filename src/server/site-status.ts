/**
 * What the public pages need to know from the settings: whether the season
 * is on, the opening hours, and whether online ordering is open.
 *
 * This is the one place a page reads the database. The answer is cached and
 * built into the pages, so they stay fast; the settings routes call
 * `revalidateTag(SITE_STATUS_TAG)` when staff change something. With no
 * database (a build on a laptop, or before the site is connected) the
 * built-in defaults are used.
 */

import { cacheLife, cacheTag } from "next/cache";
import { hoursLines, type HoursLine } from "@/lib/hours";
import { defaultSettings, type Season, type Settings } from "@/lib/settings";
import { db, hasDatabase } from "./db";
import { isPractice } from "./clock";
import { getSettings } from "./settings";

export const SITE_STATUS_TAG = "settings";

export interface SiteStatus {
  /** True on the practice site. */
  practice: boolean;
  season: Season;
  hours: HoursLine[];
  /** True when customers can order online right now in principle. */
  onlineOrdering: boolean;
}

function statusFrom(settings: Settings, practice: boolean): SiteStatus {
  return {
    practice,
    season: settings.season,
    hours: hoursLines(settings.weeklyHours),
    onlineOrdering: settings.onlineOrdering && !settings.season.closed,
  };
}

export async function getSiteStatus(): Promise<SiteStatus> {
  "use cache";
  cacheLife("minutes");
  cacheTag(SITE_STATUS_TAG);
  if (!hasDatabase()) return statusFrom(defaultSettings, false);
  try {
    const sql = db();
    return statusFrom(await getSettings(sql), await isPractice(sql));
  } catch (error) {
    console.error("Could not read the site settings; showing the defaults.", error);
    return statusFrom(defaultSettings, false);
  }
}

/** What the order page can show before the browser has asked anything: is ordering open, and what has run out. */
export interface OrderStart {
  practice: boolean;
  onlineOrdering: boolean;
  closedMessage?: string;
  maxPies: number;
  soldOut: string[];
}

function startFrom(settings: Settings, practice: boolean): OrderStart {
  return {
    practice,
    onlineOrdering: settings.onlineOrdering && !settings.season.closed,
    closedMessage: settings.season.closed ? settings.season.banner : undefined,
    maxPies: settings.maxPiesPerOnlineOrder,
    soldOut: settings.soldOut,
  };
}

/**
 * Built into the order page like the rest of the site status, and cleared by
 * the same tag, so ticking something sold out shows on the next visit. The
 * page still asks `/api/order/config` as it opens and again before paying;
 * this only saves the customer looking at "Loading" meanwhile.
 */
export async function getOrderStart(): Promise<OrderStart> {
  "use cache";
  cacheLife("minutes");
  cacheTag(SITE_STATUS_TAG);
  if (!hasDatabase()) return startFrom(defaultSettings, false);
  try {
    const sql = db();
    return startFrom(await getSettings(sql), await isPractice(sql));
  } catch (error) {
    console.error("Could not read the site settings; showing the defaults.", error);
    return startFrom(defaultSettings, false);
  }
}
