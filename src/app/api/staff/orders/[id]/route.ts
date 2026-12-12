import { db } from "@/server/db";
import { bad } from "@/server/errors";
import { cancelByStaff, editStaffOrder, getStaffOrder, moveOrder, refundOrder, setOrderDone, setOrderPaid } from "@/server/orders";
import { readJson, requireStaff, route } from "@/server/request";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  await requireStaff();
  const { id } = await context.params;
  return { order: await getStaffOrder(db(), id) };
});

/**
 * Changes an order. `action` is one of: edit (with `text`), done, reopen,
 * paid, unpaid, move (with `time`), cancel, refund (with `amountCents` and
 * `alreadyRefunded`, the amount the screen showed as refunded so far).
 */
export const POST = route<Context>(async (request, context) => {
  const user = await requireStaff();
  const { id } = await context.params;
  const body = await readJson(request);
  const actor = { name: user.name, id: user.id, role: user.role };
  const sql = db();
  const revision = typeof body.revision === "string" ? body.revision : undefined;
  switch (body.action) {
    case "edit":
      await editStaffOrder(sql, id, { text: String(body.text ?? ""), actor, revision, override: body.override === true });
      break;
    case "done":
    case "reopen":
      await setOrderDone(sql, id, body.action === "done", actor, revision);
      break;
    case "paid":
    case "unpaid":
      await setOrderPaid(sql, id, body.action === "paid", actor, revision);
      break;
    case "move":
      await moveOrder(sql, id, Number(body.time), actor, body.override === true, revision);
      break;
    case "cancel":
      await cancelByStaff(sql, id, actor, revision);
      break;
    case "refund":
      await refundOrder(sql, id, Number(body.amountCents), actor, Number(body.alreadyRefunded));
      break;
    default:
      throw bad("Unknown action.");
  }
  return { order: await getStaffOrder(sql, id) };
});
