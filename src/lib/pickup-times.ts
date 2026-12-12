/**
 * Pickup time rules, as described by the family.
 *
 * The evening is divided into five-minute blocks (5:00, 5:05, 5:10). A pickup
 * order is given one minute inside a block, and that minute is the customer's
 * "number" when they collect ("5:32"). Dine-in and walk-in orders are not
 * given a choice: they are slotted a fixed number of minutes after ordering.
 *
 * Times are minutes since midnight, restaurant local time (5:15pm = 1035).
 */

export interface TimingSettings {
  /** Length of a block in minutes. */
  blockMinutes: number;
  /** A pickup order may not push a block's pie count past this. */
  maxPiesPerBlock: number;
  /**
   * Once every minute in a block is taken, pickup orders may share a minute
   * until the block holds this many pies.
   */
  minPiesPerBlock: number;
  /** Earliest pickup time offered online, in minutes from now. */
  pickupLeadMinutes: number;
  /** Dine-in and walk-in orders are slotted this many minutes from now. */
  inPersonLeadMinutes: number;
}

export const defaultTimingSettings: TimingSettings = {
  blockMinutes: 5,
  maxPiesPerBlock: 20,
  minPiesPerBlock: 15,
  pickupLeadMinutes: 10,
  inPersonLeadMinutes: 10,
};

export type OrderKind = "pickup" | "dineIn" | "walkIn";

/** The part of an order already on the board that timing cares about. */
export interface BoardEntry {
  time: number;
  /** Large, My Pie and gluten free pies each count as one. */
  pies: number;
  kind: OrderKind;
}

export interface PickupRequest {
  /** Current time. */
  now: number;
  /** Number of pies in the order being placed. */
  pies: number;
  entries: BoardEntry[];
  settings: TimingSettings;
  /** Block start times staff have removed from online ordering. */
  closedBlocks?: number[];
  firstBlock?: number;
  /** The kitchen may close partway through its final block. */
  lastMinute?: number;
  /** Start of the last block of the night. */
  lastBlock: number;
}

export function blockStart(time: number, settings: TimingSettings): number {
  return Math.floor(time / settings.blockMinutes) * settings.blockMinutes;
}

/** Pies of every kind in a block: pickup, dine-in and walk-in all count. */
export function piesInBlock(
  entries: BoardEntry[],
  block: number,
  settings: TimingSettings,
): number {
  return entries
    .filter((e) => blockStart(e.time, settings) === block)
    .reduce((sum, e) => sum + e.pies, 0);
}

/**
 * The minute a new online pickup order would get in a block, or null if the
 * block cannot take it.
 */
export function findPickupMinute(block: number, req: PickupRequest): number | null {
  const { now, pies, entries, settings } = req;
  if (block < (req.firstBlock ?? 0) || block > req.lastBlock || blockStart(block, settings) !== block) return null;
  if (req.closedBlocks?.includes(block)) return null;
  if (piesInBlock(entries, block, settings) + pies > settings.maxPiesPerBlock) {
    return null;
  }

  const earliest = now + settings.pickupLeadMinutes;
  const minutes: number[] = [];
  for (let m = block; m < block + settings.blockMinutes; m++) {
    if (m >= earliest && m <= (req.lastMinute ?? 1439)) minutes.push(m);
  }
  if (minutes.length === 0) return null;

  // Only pickup orders hold a minute; dine-in and walk-in go by table.
  const pickupPiesAt = (minute: number) =>
    entries
      .filter((e) => e.kind === "pickup" && e.time === minute)
      .reduce((sum, e) => sum + e.pies, 0);
  const isTaken = (minute: number) =>
    entries.some((e) => e.kind === "pickup" && e.time === minute);

  const free = minutes.find((m) => !isTaken(m));
  if (free !== undefined) return free;

  // Every minute is taken. Share one only while the block is under its minimum.
  if (piesInBlock(entries, block, settings) >= settings.minPiesPerBlock) return null;
  return minutes.reduce((best, m) => (pickupPiesAt(m) < pickupPiesAt(best) ? m : best));
}

/** Block start times an online customer can choose from. */
export function availablePickupBlocks(req: PickupRequest): number[] {
  const { settings } = req;
  const first = Math.max(req.firstBlock ?? 0, blockStart(req.now + settings.pickupLeadMinutes, settings));
  const blocks: number[] = [];
  for (let b = first; b <= req.lastBlock; b += settings.blockMinutes) {
    if (findPickupMinute(b, req) !== null) blocks.push(b);
  }
  return blocks;
}

export interface PickupAssignment {
  /** The customer's pickup time, to the minute. */
  time: number;
  /** True when the requested block filled up and a later one was used. */
  movedToLaterBlock: boolean;
}

/**
 * Search forward for a suggestion or a simulated arrival. Checkout must call
 * findPickupMinute for the selected block and ask again if that block filled.
 */
export function assignPickupTime(
  requestedBlock: number,
  req: PickupRequest,
): PickupAssignment | null {
  const { settings } = req;
  for (let b = Math.max(requestedBlock, req.firstBlock ?? 0, blockStart(req.now + settings.pickupLeadMinutes, settings)); b <= req.lastBlock; b += settings.blockMinutes) {
    const time = findPickupMinute(b, req);
    if (time !== null) return { time, movedToLaterBlock: b !== requestedBlock };
  }
  return null;
}

/**
 * Dine-in and walk-in orders are not limited by the block maximum: they are
 * always slotted a fixed time from now so people in the room are not kept
 * waiting.
 */
export function inPersonTime(now: number, settings: TimingSettings): number {
  return now + settings.inPersonLeadMinutes;
}

/** "5:32" for display on the board and to the customer. */
export function formatTime(time: number): string {
  const hour24 = Math.floor(time / 60);
  const hour12 = ((hour24 + 11) % 12) + 1;
  return `${hour12}:${String(time % 60).padStart(2, "0")}`;
}

/** The number staff say over the phone. 6:57 PM is 657. */
export function pickupNumber(time: number): string {
  return formatTime(time).replace(":", "");
}
