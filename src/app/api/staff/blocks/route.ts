import { db } from "@/server/db";
import { setAllBlocksClosed, setBlockClosed } from "@/server/orders";
import { readJson, requireStaff, route } from "@/server/request";

/**
 * Takes a pickup time off online ordering or puts it back:
 * `{ date, block, closed }`. With `all: true` it does every remaining time
 * of the day, to pause online orders on a slammed night.
 */
export const POST = route(async (request) => {
  const user = await requireStaff();
  const body = await readJson(request);
  const actor = { name: user.name, id: user.id, role: user.role };
  if (body.all) await setAllBlocksClosed(db(), String(body.date), Boolean(body.closed), actor);
  else await setBlockClosed(db(), String(body.date), Number(body.block), Boolean(body.closed), actor);
  return { ok: true };
});
