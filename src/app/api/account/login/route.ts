import { loginCustomer } from "@/server/auth";
import { db } from "@/server/db";
import { clientIp, CUSTOMER_COOKIE, readJson, route, setSessionCookie } from "@/server/request";

export const POST = route(async (request) => {
  const body = await readJson(request);
  const session = await loginCustomer(db(), { email: body.email, password: body.password, ip: await clientIp() });
  await setSessionCookie(CUSTOMER_COOKIE, session.token, session.days);
  return { ok: true };
});
