import { checkSettings, mergeSettings, settingsAllowed, SettingsProblem, type Settings, type SettingsRole } from "@/lib/settings";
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
export async function updateSettingsAs(sql: Db, role: SettingsRole, actor: string, changes: Record<string, unknown>): Promise<Settings> {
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
  const next = await updateSettings(sql, checked);
  await sql`
    insert into activity (actor, action, detail)
    values (${actor}, 'changed settings', ${sql.json({ changed: Object.keys(checked) } as never)})`;
  return next;
}
