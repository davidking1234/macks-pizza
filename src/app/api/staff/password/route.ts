import { PRACTICE_LOGIN } from "@/lib/practice-login";
import { changeStaffPassword } from "@/server/auth";
import { db } from "@/server/db";
import { bad } from "@/server/errors";
import { readJson, requireStaff, route } from "@/server/request";

export const POST = route(async (request) => {
  const user = await requireStaff("employee", { beforePasswordChange: true });
  if (user.username === PRACTICE_LOGIN.username) throw bad("Everyone trying the practice site shares this sign-in, so its password stays as it is.");
  const body = await readJson(request);
  await changeStaffPassword(db(), user.id, body.current, body.next, user.sessionId);
  return { ok: true };
});
