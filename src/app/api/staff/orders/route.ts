import { isDay } from "@/lib/time";
import { db } from "@/server/db";
import { createStaffOrder, searchOrders } from "@/server/orders";
import { readJson, requireStaff, route } from "@/server/request";

/** Order history: ?date=, or ?from=&to=, and ?q= to search names and phones. */
export const GET = route(async (request) => {
  await requireStaff();
  const params = new URL(request.url).searchParams;
  const day = (name: string) => (isDay(params.get(name)) ? (params.get(name) as string) : undefined);
  return { orders: await searchOrders(db(), { date: day("date"), from: day("from"), to: day("to"), text: params.get("q") ?? undefined }) };
});

/** Adds an order typed in shorthand. */
export const POST = route(async (request) => {
  const user = await requireStaff();
  const body = await readJson(request);
  const order = await createStaffOrder(db(), {
    text: String(body.text ?? ""),
    date: isDay(body.date) ? body.date : undefined,
    actor: { name: user.name, id: user.id, role: user.role },
  });
  return { order };
});
