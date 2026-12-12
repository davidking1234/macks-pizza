import { revalidateTag } from "next/cache";
import { settingsAllowed } from "@/lib/settings";
import { db } from "@/server/db";
import { readJson, requireStaff, route } from "@/server/request";
import { getSettings, updateSettingsAs } from "@/server/settings";
import { SITE_STATUS_TAG } from "@/server/site-status";
import { pushSquareHoursIfConnected } from "@/server/square-hours";

/** The settings, and which of them this person may change. */
export const GET = route(async () => {
  const user = await requireStaff();
  return { settings: await getSettings(db()), canChange: [...settingsAllowed(user.role)] };
});

/**
 * Saves the settings sent. Each role may only change its own (see
 * settingsByRole). Saving `weeklyHours` also updates Square when it is
 * connected: `squareUpdated` says whether it did, `warning` why not.
 */
export const POST = route(async (request) => {
  const user = await requireStaff();
  const { reviewed, ...body } = await readJson(request);
  const settings = await updateSettingsAs(db(), user.role, user.name, body, typeof reviewed === "string" ? reviewed : undefined);
  // Square holds the shop's weekly hours too, so pass a change on to it.
  const square = "weeklyHours" in body ? await pushSquareHoursIfConnected(db()) : undefined;
  // The public pages show the season and hours, so rebuild them now.
  revalidateTag(SITE_STATUS_TAG, { expire: 0 });
  return { settings, squareUpdated: square?.sent, warning: square?.problem };
});
