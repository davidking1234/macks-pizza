import { changeStaffPassword } from "@/server/auth";
import { db } from "@/server/db";
import { readJson, requireStaff, route } from "@/server/request";

export const POST = route(async (request) => {
  const user = await requireStaff("employee", { beforePasswordChange: true });
  const body = await readJson(request);
  await changeStaffPassword(db(), user.id, body.current, body.next, user.sessionId);
  return { ok: true };
});
