/**
 * Everything staff can change without a developer: pies per block, lead
 * times, hours, the season, and which kinds of ordering are switched on.
 *
 * Stored as one JSON document in the `settings` table. Anything missing there
 * falls back to the defaults below, so new settings can be added safely.
 */

import { defaultTimingSettings, type TimingSettings } from "./pickup-times";
import { weekdayOf } from "./time";

export interface BlockLimits {
  /** A pickup order may not push a block past this many pies. */
  max: number;
  /** Online orders share a minute until the block holds this many pies. */
  min: number;
}

/** Opening and closing time, in minutes since midnight. */
export interface OpenHours {
  open: number;
  close: number;
}

export interface SpecialDay {
  /** "2027-07-04" */
  date: string;
  /** Hours for that day, or null when closed. */
  hours: OpenHours | null;
  note?: string;
}

export interface Season {
  /** True shuts ordering and shows the closed notice on the website. */
  closed: boolean;
  /** First and last day of the season, when known. */
  opensOn?: string;
  closesOn?: string;
  banner: string;
  headline: string;
  note: string;
}

export interface Settings {
  /** One entry per weekday, Sunday first. */
  piesPerBlock: BlockLimits[];
  pickupLeadMinutes: number;
  inPersonLeadMinutes: number;
  /** How many days ahead a customer can order. */
  preorderDays: number;
  maxPiesPerOnlineOrder: number;
  /** Customers can cancel online until this long before pickup. */
  cancelCutoffMinutes: number;
  /** First pickup time is this long after opening. */
  firstPickupAfterOpenMinutes: number;
  /** Last pickup block starts this long before closing. */
  lastPickupBeforeCloseMinutes: number;
  tipPercents: number[];
  /** Online pickup ordering. */
  onlineOrdering: boolean;
  /** Ordering from a phone at a table, by QR code. */
  dineInPhoneOrdering: boolean;
  /** Ordering from a phone at the counter. */
  walkInPhoneOrdering: boolean;
  /** "phone": tables pay by card when they order. "reader": they pay staff. */
  dineInPayment: "phone" | "reader";
  /** One entry per weekday, Sunday first. Null is closed. */
  weeklyHours: (OpenHours | null)[];
  specialDays: SpecialDay[];
  season: Season;
  /** Menu ids and topping names that are sold out today. */
  soldOut: string[];
  /** Replies to order emails go here. */
  orderEmail: string;
}

const hour = (h: number, m = 0) => h * 60 + m;

export const defaultSettings: Settings = {
  piesPerBlock: [
    { max: 15, min: 11 },
    { max: 10, min: 8 },
    { max: 10, min: 8 },
    { max: 10, min: 8 },
    { max: 10, min: 8 },
    { max: 20, min: 15 },
    { max: 20, min: 15 },
  ],
  pickupLeadMinutes: 10,
  inPersonLeadMinutes: 10,
  preorderDays: 7,
  maxPiesPerOnlineOrder: 10,
  cancelCutoffMinutes: 120,
  firstPickupAfterOpenMinutes: 5,
  lastPickupBeforeCloseMinutes: 5,
  tipPercents: [10, 15, 20],
  onlineOrdering: true,
  dineInPhoneOrdering: false,
  walkInPhoneOrdering: false,
  dineInPayment: "reader",
  weeklyHours: [
    { open: hour(11, 30), close: hour(20) },
    { open: hour(11, 30), close: hour(20) },
    { open: hour(11, 30), close: hour(20) },
    { open: hour(11, 30), close: hour(20) },
    { open: hour(11, 30), close: hour(20) },
    { open: hour(11, 30), close: hour(21) },
    { open: hour(11, 30), close: hour(21) },
  ],
  specialDays: [],
  season: {
    closed: true,
    banner: "Closed for the season. See you in Spring 2027!",
    headline: "The 2027 season begins Friday, April 30th.",
    note: "Online ordering opens when we do.",
  },
  soldOut: [],
  orderEmail: "mackspizzaofshorders@gmail.com",
};

/** Stored settings over the defaults. Unknown keys are dropped. */
export function mergeSettings(stored: unknown): Settings {
  const data = (stored && typeof stored === "object" ? stored : {}) as Partial<Settings>;
  const merged = { ...defaultSettings } as Record<string, unknown>;
  for (const key of Object.keys(defaultSettings) as (keyof Settings)[]) {
    if (data[key] !== undefined && data[key] !== null) merged[key] = data[key];
  }
  const result = merged as unknown as Settings;
  result.season = { ...defaultSettings.season, ...result.season };
  if (!Array.isArray(result.piesPerBlock) || result.piesPerBlock.length !== 7) result.piesPerBlock = defaultSettings.piesPerBlock;
  if (!Array.isArray(result.weeklyHours) || result.weeklyHours.length !== 7) result.weeklyHours = defaultSettings.weeklyHours;
  return result;
}

/** The timing rules for one day, in the shape `pickup-times.ts` uses. */
export function timingFor(settings: Settings, day: string): TimingSettings {
  const limits = settings.piesPerBlock[weekdayOf(day)];
  return {
    blockMinutes: defaultTimingSettings.blockMinutes,
    maxPiesPerBlock: limits.max,
    minPiesPerBlock: Math.min(limits.min, limits.max),
    pickupLeadMinutes: settings.pickupLeadMinutes,
    inPersonLeadMinutes: settings.inPersonLeadMinutes,
  };
}

/** Opening hours on a day, or null when the restaurant is closed. */
export function hoursOn(settings: Settings, day: string): OpenHours | null {
  const { season } = settings;
  if (season.closed) return null;
  if (season.opensOn && day < season.opensOn) return null;
  if (season.closesOn && day > season.closesOn) return null;
  const special = settings.specialDays.find((entry) => entry.date === day);
  if (special) return special.hours;
  return settings.weeklyHours[weekdayOf(day)];
}

export interface PickupWindow {
  /** Start of the first and last pickup blocks of the day. */
  firstBlock: number;
  lastBlock: number;
}

/** The pickup blocks offered on a day, or null when closed. */
export function pickupWindow(settings: Settings, day: string): PickupWindow | null {
  const hours = hoursOn(settings, day);
  if (!hours) return null;
  const size = defaultTimingSettings.blockMinutes;
  const firstBlock = Math.ceil((hours.open + settings.firstPickupAfterOpenMinutes) / size) * size;
  const lastBlock = Math.floor((hours.close - settings.lastPickupBeforeCloseMinutes) / size) * size;
  return lastBlock >= firstBlock ? { firstBlock, lastBlock } : null;
}
