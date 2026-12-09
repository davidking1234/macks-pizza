import { endSession } from "@/server/auth";
import { db } from "@/server/db";
import { clearSessionCookie, CUSTOMER_COOKIE, route, sessionToken } from "@/server/request";

export const POST = route(async () => {
  const token = await sessionToken(CUSTOMER_COOKIE);
  if (token) await endSession(db(), token);
  await clearSessionCookie(CUSTOMER_COOKIE);
  return { ok: true };
});
