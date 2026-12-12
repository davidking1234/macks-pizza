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
  /** When Square was last asked for its hours. Set by the server only. */
  squareHoursCheckedAt: string;
  /** True when hours saved here still have to reach Square. Set by the server only. */
  squareHoursUnsent: boolean;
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
    note: "Thank you for a great season!",
  },
  soldOut: [],
  orderEmail: "mackspizzaofshorders@gmail.com",
  squareHoursCheckedAt: "",
  squareHoursUnsent: false,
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
  const lastBlock = Math.floor((hours.close - Math.max(1, settings.lastPickupBeforeCloseMinutes)) / size) * size;
  return lastBlock >= firstBlock ? { firstBlock, lastBlock } : null;
}

/** A problem with a settings change, worded for staff. */
export class SettingsProblem extends Error {}

export type SettingsRole = "employee" | "manager" | "admin";

/** Which settings each role may change. Higher roles include the lower ones. */
export const settingsByRole: Record<SettingsRole, (keyof Settings)[]> = {
  employee: ["soldOut"],
  manager: [
    "piesPerBlock",
    "pickupLeadMinutes",
    "inPersonLeadMinutes",
    "firstPickupAfterOpenMinutes",
    "lastPickupBeforeCloseMinutes",
    "weeklyHours",
    "specialDays",
  ],
  admin: [
    "preorderDays",
    "maxPiesPerOnlineOrder",
    "cancelCutoffMinutes",
    "tipPercents",
    "onlineOrdering",
    "dineInPhoneOrdering",
    "walkInPhoneOrdering",
    "dineInPayment",
    "season",
    "orderEmail",
  ],
};

export function settingsAllowed(role: SettingsRole): Set<keyof Settings> {
  const allowed = new Set<keyof Settings>(settingsByRole.employee);
  if (role !== "employee") for (const key of settingsByRole.manager) allowed.add(key);
  if (role === "admin") for (const key of settingsByRole.admin) allowed.add(key);
  return allowed;
}

function whole(value: unknown, label: string, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new SettingsProblem(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return number;
}

function openHours(value: unknown, label: string): OpenHours | null {
  if (value === null) return null;
  const input = value as Partial<OpenHours> | undefined;
  const open = whole(input?.open, `${label} opening time`, 0, 1439);
  const close = whole(input?.close, `${label} closing time`, 0, 1439);
  if (close <= open) throw new SettingsProblem(`${label}: closing time must be after opening time.`);
  return { open, close };
}

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * Checks settings typed into the admin screen and returns them tidied, or
 * throws a SettingsProblem that says what to fix.
 */
export function checkSettings(changes: Record<string, unknown>): Partial<Settings> {
  const result: Partial<Settings> = {};
  for (const [key, value] of Object.entries(changes)) {
    switch (key as keyof Settings) {
      case "piesPerBlock": {
        if (!Array.isArray(value) || value.length !== 7) throw new SettingsProblem("Pies per block needs all seven days.");
        result.piesPerBlock = value.map((entry: Partial<BlockLimits>, index) => {
          const max = whole(entry?.max, `${dayNames[index]} most pies`, 1, 60);
          const min = whole(entry?.min, `${dayNames[index]} share numbers until`, 0, 60);
          if (min > max) throw new SettingsProblem(`${dayNames[index]}: "Share numbers until" cannot be more than the most pies.`);
          return { max, min };
        });
        break;
      }
      case "pickupLeadMinutes":
        result.pickupLeadMinutes = whole(value, "Pickup lead time", 0, 180);
        break;
      case "inPersonLeadMinutes":
        result.inPersonLeadMinutes = whole(value, "In-person lead time", 0, 120);
        break;
      case "preorderDays":
        result.preorderDays = whole(value, "Days ahead", 0, 30);
        break;
      case "maxPiesPerOnlineOrder":
        result.maxPiesPerOnlineOrder = whole(value, "Most pies per online order", 1, 50);
        break;
      case "cancelCutoffMinutes":
        result.cancelCutoffMinutes = whole(value, "Cancel cut-off", 0, 1440);
        break;
      case "firstPickupAfterOpenMinutes":
        result.firstPickupAfterOpenMinutes = whole(value, "First pickup after opening", 0, 120);
        break;
      case "lastPickupBeforeCloseMinutes":
        result.lastPickupBeforeCloseMinutes = whole(value, "Last pickup before closing", 0, 120);
        break;
      case "tipPercents": {
        if (!Array.isArray(value) || value.length < 1 || value.length > 4) throw new SettingsProblem("Give between one and four tip choices.");
        result.tipPercents = value.map((entry) => whole(entry, "Tip percent", 1, 50));
        break;
      }
      case "onlineOrdering":
      case "dineInPhoneOrdering":
      case "walkInPhoneOrdering":
        result[key as "onlineOrdering"] = Boolean(value);
        break;
      case "dineInPayment":
        if (value !== "phone" && value !== "reader") throw new SettingsProblem("Choose how tables pay.");
        result.dineInPayment = value;
        break;
      case "weeklyHours": {
        if (!Array.isArray(value) || value.length !== 7) throw new SettingsProblem("Hours need all seven days.");
        result.weeklyHours = value.map((entry, index) => openHours(entry, dayNames[index]));
        break;
      }
      case "specialDays": {
        if (!Array.isArray(value) || value.length > 100) throw new SettingsProblem("That is too many special days.");
        const seen = new Set<string>();
        result.specialDays = value.map((entry: Partial<SpecialDay>) => {
          if (!isDate(entry?.date)) throw new SettingsProblem("Each special day needs a date.");
          if (seen.has(entry.date)) throw new SettingsProblem(`${entry.date} is listed twice.`);
          seen.add(entry.date);
          const note = entry.note ? String(entry.note).slice(0, 120) : undefined;
          return { date: entry.date, hours: openHours(entry.hours ?? null, entry.date), ...(note ? { note } : {}) };
        });
        result.specialDays.sort((a, b) => a.date.localeCompare(b.date));
        break;
      }
      case "season": {
        const input = (value ?? {}) as Partial<Season>;
        for (const date of [input.opensOn, input.closesOn]) {
          if (date !== undefined && date !== "" && !isDate(date)) throw new SettingsProblem("Season dates need to be real dates.");
        }
        if (input.opensOn && input.closesOn && input.closesOn < input.opensOn) {
          throw new SettingsProblem("The season cannot close before it opens.");
        }
        result.season = {
          closed: Boolean(input.closed),
          ...(input.opensOn ? { opensOn: input.opensOn } : {}),
          ...(input.closesOn ? { closesOn: input.closesOn } : {}),
          banner: String(input.banner ?? "").slice(0, 200),
          headline: String(input.headline ?? "").slice(0, 200),
          note: String(input.note ?? "").slice(0, 300),
        };
        break;
      }
      case "soldOut": {
        if (!Array.isArray(value) || value.length > 80) throw new SettingsProblem("The sold out list could not be read.");
        result.soldOut = [...new Set(value.map(String))];
        break;
      }
      case "orderEmail": {
        const email = String(value ?? "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new SettingsProblem("Please enter a valid email address.");
        result.orderEmail = email;
        break;
      }
      default:
        throw new SettingsProblem(`Unknown setting: ${key}.`);
    }
  }
  return result;
}
