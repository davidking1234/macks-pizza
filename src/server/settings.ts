import { now } from "./clock";
import { hashToken } from "./passwords";
import { blockOf } from "@/lib/board";
import { checkSettings, hoursOn, pickupWindow, mergeSettings, settingsAllowed, SettingsProblem, type Settings, type SettingsRole } from "@/lib/settings";
import type { Db, Sql } from "./db";
import { ApiError, bad } from "./errors";

export async function getSettings(sql: Db): Promise<Settings> {
  const [row] = await sql<{ data: unknown }[]>`select data from settings`;
  return mergeSettings(row?.data);
}

/**
 * Saves the given settings over what is stored and returns the result. The
 * row is locked while it is read and written, so two people saving different
 * settings at the same moment both keep their change.
 */
export async function updateSettings(sql: Db, changes: Partial<Settings>): Promise<Settings> {
  const save = async (tx: Db): Promise<Settings> => {
    const [row] = await tx<{ data: unknown }[]>`select data from settings for update`;
    const next = mergeSettings({ ...mergeSettings(row?.data), ...changes });
    await tx`update settings set data = ${tx.json(next as never)}, updated_at = now()`;
    return next;
  };
  // Already inside a transaction: use it. Otherwise open one for the lock.
  return "begin" in sql ? ((sql as Sql).begin((tx) => save(tx)) as Promise<Settings>) : save(sql);
}

/** Saves settings sent from a staff screen, if this role may change them. */
export async function updateSettingsAs(sql: Db, role: SettingsRole, actor: string, changes: Record<string, unknown>, reviewed?: string): Promise<Settings> {
  const allowed = settingsAllowed(role);
  for (const key of Object.keys(changes)) {
    if (!allowed.has(key as keyof Settings)) {
      throw new ApiError(403, role === "manager" ? "Only an admin can change that setting." : "Only a manager or admin can change that setting.");
    }
  }
  let checked: Partial<Settings>;
  try {
    checked = checkSettings(changes);
  } catch (error) {
    if (error instanceof SettingsProblem) throw bad(error.message);
    throw error;
  }
  const save = async (tx: Db) => {
    // Booking transactions take a shared lock here through ticket insertion.
    // The second click must cover exactly the commitments the manager saw.
    await tx`select 1 from settings for update`;
    if (["weeklyHours", "specialDays", "season", "firstPickupAfterOpenMinutes", "lastPickupBeforeCloseMinutes"].some(key => key in checked)) {
      const before = await getSettings(tx);
      const after = { ...before, ...checked };
      const current = await now(tx);
      type PromiseRow = { id: string; day: string; minute: number; kind: string };
      const orders = await tx<PromiseRow[]>`
        select id, service_date::text as day, time_min as minute, kind from orders
        where status in ('open', 'pending') and service_date >= ${current.date} order by service_date, id`;
      const fits = (config: Settings, { day, minute, kind }: PromiseRow) => {
        const hours = hoursOn(config, day);
        if (!hours || minute < hours.open || minute >= hours.close) return false;
        if (kind !== "pickup") return true;
        const window = pickupWindow(config, day);
        return window && blockOf(minute) >= window.firstBlock && blockOf(minute) <= window.lastBlock;
      };
      const affected = orders.filter(order => fits(before, order) && !fits(after, order));
      const review = hashToken(JSON.stringify([checked, affected]));
      if (affected.length && reviewed !== review) {
        const days = [...new Set(affected.map(order => order.day))].join(", ");
        throw new ApiError(409, `${affected.length} ${affected.length === 1 ? "order or hold falls" : "orders or holds fall"} outside these hours on ${days}. Check Orders and contact affected customers. Saving won’t move or refund them.`, { review });
      }
    }
    const next = await updateSettings(tx, checked);
    await tx`
      insert into activity (actor, action, detail)
      values (${actor}, 'changed settings', ${tx.json({ changed: Object.keys(checked) } as never)})`;
    return next;
  };
  return "begin" in sql ? (sql as Sql).begin(tx => save(tx)) : save(sql);
}
