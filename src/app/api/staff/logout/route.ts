import { endSession } from "@/server/auth";
import { db } from "@/server/db";
import { clearSessionCookie, route, sessionToken, STAFF_COOKIE } from "@/server/request";

export const POST = route(async () => {
  const token = await sessionToken(STAFF_COOKIE);
  if (token) await endSession(db(), token);
  await clearSessionCookie(STAFF_COOKIE);
  return { ok: true };
});
