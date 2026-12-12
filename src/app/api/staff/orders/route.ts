import { isDay } from "@/lib/time";
import { bad } from "@/server/errors";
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
  if (body.date !== undefined && !isDay(body.date)) throw bad("Check the service date.");
  const order = await createStaffOrder(db(), {
    text: String(body.text ?? ""),
    date: isDay(body.date) ? body.date : undefined,
    expectedTime: body.expectedTime === undefined ? undefined : Number(body.expectedTime),
    mode: body.mode === "walkIn" || body.mode === "pickup" ? body.mode : "auto",
    override: body.override === true,
    requestId: body.requestId ? String(body.requestId) : undefined,
    actor: { name: user.name, id: user.id, role: user.role },
  });
  return { order };
});
