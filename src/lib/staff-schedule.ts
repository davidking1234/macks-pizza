import { blockStart, assignPickupTime, inPersonTime, piesInBlock, type BoardEntry, type OrderKind, type TimingSettings } from "./pickup-times";
import type { OpenHours, PickupWindow } from "./settings";
import { formatClock } from "./time";

export interface ScheduleDay {
  date: string;
  now: { date: string; minutes: number };
  timing: TimingSettings;
  window: PickupWindow | null;
  hours: OpenHours | null;
}

export type StaffMode = "auto" | "pickup" | "walkIn";
export function staffKind(order: { table?: string; time?: number; name?: string; phone?: string }, mode: StaffMode): OrderKind {
  if (order.table) return "dineIn";
  if (mode !== "auto") return mode;
  return order.time !== undefined || order.name || order.phone ? "pickup" : "walkIn";
}

export interface StaffQuote {
  time?: number;
  problem?: string;
  alternative?: number;
  override?: string;
  shared?: boolean;
}

/** Shared by instant entry preview and the transaction that actually books it.
 * Staff-only online closures don't stop phone calls. */
export function staffQuote(day: ScheduleDay, entries: BoardEntry[], kind: OrderKind, pies: number, requested?: number): StaffQuote {
  const { date, now, timing, window, hours } = day;
  if (date < now.date) return { problem: "That day has passed. Go back to today or choose a future day." };
  if (!hours) return { problem: "The shop is closed that day. Check hours or choose another day." };
  const today = date === now.date;
  if (kind !== "pickup") {
    if (requested !== undefined) return { problem: "Remove the time for a table or walk-in order." };
    if (!today || now.minutes < hours.open || now.minutes >= hours.close) return { problem: "Take table and walk-in orders during service today." };
    const time = inPersonTime(now.minutes, timing);
    if (time >= hours.close) return { problem: "That would be after closing. Check with the kitchen." };
    return { time };
  }
  if (!window) return { problem: "No pickup times that day. Check hours or choose another day." };
  const request = { ...window, entries, pies, settings: timing, now: today ? now.minutes : -1440, lastMinute: hours.close - 1 };
  const next = assignPickupTime(window.firstBlock, request)?.time;
  const time = requested ?? next;
  if (time === undefined) {
    return { problem: pies > timing.maxPiesPerBlock
      ? "Too many pies for one block. Check with the kitchen and type an agreed time."
      : "No pickup times left. Choose another day or check with the kitchen." };
  }
  const block = blockStart(time, timing);
  const invalid = today && time < now.minutes ? `${formatClock(time)} has passed.`
    : time >= hours.close || block < window.firstBlock || block > window.lastBlock ? `${formatClock(time)} is outside pickup hours.`
    : today && time < now.minutes + timing.pickupLeadMinutes ? `Allow at least ${timing.pickupLeadMinutes} minutes for pickup.` : "";
  if (invalid) return { problem: invalid + (next === undefined ? " No open times left. Choose another day." : ""), alternative: next };
  const total = piesInBlock(entries, block, timing) + pies;
  const shared = entries.some(e => e.kind === "pickup" && e.time === time);
  return {
    time, shared,
    override: total > timing.maxPiesPerBlock
      ? `${formatClock(block)} would have ${total} pies, over the limit of ${timing.maxPiesPerBlock}. Check with the kitchen.`
      : undefined,
    alternative: total > timing.maxPiesPerBlock ? next : undefined,
  };
}
