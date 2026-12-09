import { db } from "@/server/db";
import { placeOnlineOrder } from "@/server/orders";
import { currentCustomer, readJson, route } from "@/server/request";

/** Places an online pickup order and charges the card. */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  return placeOnlineOrder(db(), {
    items: body.items,
    date: body.date,
    block: body.block,
    name: body.name,
    phone: body.phone,
    email: body.email,
    tipCents: body.tipCents,
    sourceId: body.sourceId,
    idempotencyKey: body.idempotencyKey,
    customerId: customer?.id,
    origin: new URL(request.url).origin,
  });
});
