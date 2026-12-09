import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { checkLimit, noteAttempt } from "@/server/limits";
import { placeOnlineOrder } from "@/server/orders";
import { clientIp, currentCustomer, readJson, route } from "@/server/request";

/** Places an online pickup order and charges the card. */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  // A handful of declined cards from one address is enough: stop there.
  const key = `card:${await clientIp()}`;
  await checkLimit(db(), key, 6, 30, "Too many declined cards. Please call us to order, or try again in half an hour.");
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
  }).catch(async (error) => {
    if (error instanceof ApiError && error.status === 402) await noteAttempt(db(), key);
    throw error;
  });
});
