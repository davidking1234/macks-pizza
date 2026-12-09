import { requestPasswordReset, resetPassword } from "@/server/auth";
import { db } from "@/server/db";
import { countAttempt } from "@/server/limits";
import { clientIp, CUSTOMER_COOKIE, readJson, route, setSessionCookie, siteOrigin } from "@/server/request";

/**
 * A forgotten password. `{ email }` emails a link; `{ token, password }`,
 * sent from that link, sets the new password and signs the customer in.
 */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const sql = db();
  await countAttempt(sql, `reset:${await clientIp()}`, 10, 60, "Too many tries from here. Please try again in an hour, or call us.");
  if (body.token !== undefined) {
    const session = await resetPassword(sql, { token: body.token, password: body.password });
    await setSessionCookie(CUSTOMER_COOKIE, session.token, session.days);
    return { ok: true };
  }
  await requestPasswordReset(sql, { email: body.email, origin: siteOrigin(request) });
  // The same answer whether or not there is an account with that email.
  return { ok: true };
});
