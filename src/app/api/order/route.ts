import { after } from "next/server";
import { isPractice } from "@/server/clock";
import { db } from "@/server/db";
import { countAttempt } from "@/server/limits";
import { placeOnlineOrder, settleHeldOrders } from "@/server/orders";
import { clientIp, currentCustomer, readJson, route, siteOrigin } from "@/server/request";

/** Places an online pickup order and charges the card. */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  // Every go at paying counts, so the checkout cannot be used to try out stolen cards.
  // The practice site never touches a real card, and a whole practice night may
  // be ordered from one building, so its limit is roomy.
  const tries = (await isPractice(db())) ? 300 : 15;
  await countAttempt(db(), `card:${await clientIp()}`, tries, 30, "Too many tries at paying from here. Please call us to order, or try again in half an hour.");
  // Afterwards, tidy up any earlier checkout that never got a clear answer from the card company.
  after(() => settleHeldOrders(db()).catch((error) => console.error("Could not settle held orders", error)));
  return placeOnlineOrder(db(), {
    items: body.items,
    date: body.date,
    block: body.block,
    name: body.name,
    phone: body.phone,
    email: body.email,
    tipCents: body.tipCents,
    expectedTotalCents: body.expectedTotalCents,
    sourceId: body.sourceId,
    idempotencyKey: body.idempotencyKey,
    customerId: customer?.id,
    origin: siteOrigin(request),
  });
});
