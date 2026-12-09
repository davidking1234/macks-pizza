import { setActingRole, type Role } from "@/server/auth";
import { db } from "@/server/db";
import { readJson, requireStaff, route } from "@/server/request";

/** Try the staff screens as a lower role, or go back to your own (role: null). */
export const POST = route(async (request) => {
  const user = await requireStaff();
  const body = await readJson(request);
  await setActingRole(db(), user, (body.role as Role | null) ?? null);
  return { ok: true };
});
