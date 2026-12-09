import { registerCustomer } from "@/server/auth";
import { db } from "@/server/db";
import { CUSTOMER_COOKIE, readJson, route, setSessionCookie } from "@/server/request";

export const POST = route(async (request) => {
  const body = await readJson(request);
  const session = await registerCustomer(db(), { email: body.email, name: body.name, phone: body.phone, password: body.password });
  await setSessionCookie(CUSTOMER_COOKIE, session.token, session.days);
  return { ok: true };
});
