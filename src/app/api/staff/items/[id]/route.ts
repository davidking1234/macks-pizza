import type { PieStage } from "@/lib/order";
import { db } from "@/server/db";
import { setItemStage } from "@/server/orders";
import { readJson, requireStaff, route } from "@/server/request";

/** Stamps a pie: `stage` is "in", "out", or "waiting" to clear the stamps. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (request, context) => {
  const user = await requireStaff();
  const { id } = await context.params;
  const body = await readJson(request);
  await setItemStage(db(), id, body.stage as PieStage, { name: user.name, id: user.id, role: user.role }, body.expected as PieStage | undefined);
  return { ok: true };
});
