import { db } from "@/server/db";
import { requireStaff, route } from "@/server/request";

/** Who did what, newest first. ?order= limits it to one order. */
export const GET = route(async (request) => {
  await requireStaff("manager");
  const sql = db();
  const order = new URL(request.url).searchParams.get("order");
  const rows = await sql<{ id: string; at: Date; actor: string; action: string; order_id: string | null }[]>`
    select id, at, actor, action, order_id from activity
    ${order && /^[0-9a-f-]{36}$/i.test(order) ? sql`where order_id = ${order}` : sql``}
    order by at desc limit 200`;
  return { activity: rows.map((row) => ({ id: String(row.id), at: row.at.toISOString(), actor: row.actor, action: row.action, orderId: row.order_id })) };
});
