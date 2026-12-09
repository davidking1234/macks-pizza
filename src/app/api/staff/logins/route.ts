import { createStaff, listStaff } from "@/server/auth";
import { db } from "@/server/db";
import { newPasscode } from "@/server/passwords";
import { readJson, requireStaff, route } from "@/server/request";

export const GET = route(async () => {
  await requireStaff("admin");
  return { staff: await listStaff(db()) };
});

/** Adds a login. The starting passcode is shown once and must be changed at first sign-in. */
export const POST = route(async (request) => {
  await requireStaff("admin");
  const body = await readJson(request);
  const passcode = newPasscode();
  await createStaff(db(), { name: body.name, username: body.username, role: body.role, password: passcode, isKitchen: Boolean(body.isKitchen), mustChangePassword: !body.isKitchen });
  return { passcode, staff: await listStaff(db()) };
});
