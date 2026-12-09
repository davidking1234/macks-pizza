import { mergeSettings, type Settings } from "@/lib/settings";
import type { Db } from "./db";

export async function getSettings(sql: Db): Promise<Settings> {
  const [row] = await sql<{ data: unknown }[]>`select data from settings`;
  return mergeSettings(row?.data);
}

/** Saves the given settings over what is stored and returns the result. */
export async function updateSettings(sql: Db, changes: Partial<Settings>): Promise<Settings> {
  const next = mergeSettings({ ...(await getSettings(sql)), ...changes });
  await sql`update settings set data = ${sql.json(next as never)}, updated_at = now()`;
  return next;
}
