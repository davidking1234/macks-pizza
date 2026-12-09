import { loginStaff } from "@/server/auth";
import { db } from "@/server/db";
import { clientIp, readJson, route, setSessionCookie, STAFF_COOKIE } from "@/server/request";

export const POST = route(async (request) => {
  const body = await readJson(request);
  const session = await loginStaff(db(), { username: body.username, password: body.password, ip: await clientIp() });
  await setSessionCookie(STAFF_COOKIE, session.token, session.days);
  return { ok: true };
});
