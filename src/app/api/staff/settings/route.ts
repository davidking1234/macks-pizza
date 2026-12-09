import { settingsAllowed } from "@/lib/settings";
import { db } from "@/server/db";
import { readJson, requireStaff, route } from "@/server/request";
import { getSettings, updateSettingsAs } from "@/server/settings";

/** The settings, and which of them this person may change. */
export const GET = route(async () => {
  const user = await requireStaff();
  return { settings: await getSettings(db()), canChange: [...settingsAllowed(user.role)] };
});

/** Saves the settings sent. Each role may only change its own (see settingsByRole). */
export const POST = route(async (request) => {
  const user = await requireStaff();
  const body = await readJson(request);
  return { settings: await updateSettingsAs(db(), user.role, user.name, body) };
});
