import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { checkLimit, noteAttempt } from "@/server/limits";
import { placeInPersonOrder } from "@/server/orders";
import { clientIp, currentCustomer, readJson, route } from "@/server/request";

/** Places an order from a phone at a table (mode "dineIn") or the counter ("walkIn"). */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  const key = `card:${await clientIp()}`;
  await checkLimit(db(), key, 6, 30, "Too many declined cards. Please order with our staff.");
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
  }).catch(async (error) => {
    if (error instanceof ApiError && error.status === 402) await noteAttempt(db(), key);
    throw error;
  });
});
