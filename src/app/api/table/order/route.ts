import { db } from "@/server/db";
import { placeInPersonOrder } from "@/server/orders";
import { currentCustomer, readJson, route } from "@/server/request";

/** Places an order from a phone at a table (mode "dineIn") or the counter ("walkIn"). */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  return placeInPersonOrder(db(), {
    mode: body.mode === "walkIn" ? "walkIn" : "dineIn",
    table: body.table,
    items: body.items,
    name: body.name,
    email: body.email,
    tipCents: body.tipCents,
    pay: body.pay,
    sourceId: body.sourceId,
    idempotencyKey: body.idempotencyKey,
    customerId: customer?.id,
    origin: new URL(request.url).origin,
  });
});
