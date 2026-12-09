import { revalidateTag } from "next/cache";
import { db } from "@/server/db";
import { bad } from "@/server/errors";
import { readJson, requireStaff, route } from "@/server/request";
import { getSettings } from "@/server/settings";
import { SITE_STATUS_TAG } from "@/server/site-status";
import { pullSquareHours, pushSquareHours, squareHoursState } from "@/server/square-hours";

/** Square's opening hours, and whether they match the site's. */
export const GET = route(async () => {
  await requireStaff("manager");
  return squareHoursState(db());
});

/** `{ action: "pull" }` copies Square's hours here; `{ action: "push" }` sends ours to Square. */
export const POST = route(async (request) => {
  const user = await requireStaff("manager");
  const body = await readJson(request);
  const sql = db();
  if (body.action === "pull") await pullSquareHours(sql);
  else if (body.action === "push") await pushSquareHours(sql);
  else throw bad("Unknown action.");
  await sql`insert into activity (actor, action) values (${user.name}, ${body.action === "pull" ? "copied opening hours from Square" : "sent opening hours to Square"})`;
  revalidateTag(SITE_STATUS_TAG, { expire: 0 });
  return { settings: await getSettings(sql) };
});
