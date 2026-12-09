import { db } from "@/server/db";
import { logActivity } from "@/server/orders";
import { readJson, requireStaff, route } from "@/server/request";
import { renewTableKeys, tableKeys } from "@/server/table-keys";

/** The key that goes in each table's printed code. */
export const GET = route(async () => {
  await requireStaff("admin");
  return { keys: await tableKeys(db()) };
});

/** `{ action: "renew" }` makes new keys: every code printed before stops working. */
export const POST = route(async (request) => {
  const staff = await requireStaff("admin");
  const body = await readJson(request);
  if (body.action !== "renew") return { keys: await tableKeys(db()) };
  const keys = await renewTableKeys(db());
  await logActivity(db(), staff.name, "made new table codes");
  return { keys };
});
