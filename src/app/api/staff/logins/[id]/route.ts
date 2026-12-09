import { listStaff, updateStaff } from "@/server/auth";
import { db } from "@/server/db";
import { newPasscode } from "@/server/passwords";
import { readJson, requireStaff, route } from "@/server/request";

/** Changes a login: `name`, `role`, `active`, or `resetPassword: true` for a new passcode. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (request, context) => {
  await requireStaff("admin");
  const { id } = await context.params;
  const body = await readJson(request);
  const passcode = body.resetPassword ? newPasscode() : undefined;
  await updateStaff(db(), id, {
    name: body.name,
    role: body.role,
    active: body.active,
    ...(passcode ? { password: passcode } : {}),
  });
  return { passcode, staff: await listStaff(db()) };
});
