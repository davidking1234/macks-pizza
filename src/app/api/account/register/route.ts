import { registerCustomer } from "@/server/auth";
import { db } from "@/server/db";
import { checkLimit, noteAttempt } from "@/server/limits";
import { clientIp, CUSTOMER_COOKIE, readJson, route, setSessionCookie } from "@/server/request";

export const POST = route(async (request) => {
  const body = await readJson(request);
  const key = `register:${await clientIp()}`;
  await checkLimit(db(), key, 10, 60, "Too many new accounts from here. Please try again later.");
  await noteAttempt(db(), key);
  const session = await registerCustomer(db(), { email: body.email, name: body.name, phone: body.phone, password: body.password });
  await setSessionCookie(CUSTOMER_COOKIE, session.token, session.days);
  return { ok: true };
});
