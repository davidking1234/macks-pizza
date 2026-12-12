import { ApiError } from "@/server/errors";
import { scanAgain, tableKeyRight } from "@/server/table-keys";
import { isPractice } from "@/server/clock";
import { db } from "@/server/db";
import { countAttempt } from "@/server/limits";
import { placeInPersonOrder } from "@/server/orders";
import { clientIp, currentCustomer, readJson, route, siteOrigin } from "@/server/request";

/** Places an order from a phone at a table (mode "dineIn") or the counter ("walkIn"). */
export const POST = route(async (request) => {
  const body = await readJson(request);
  const customer = await currentCustomer();
  const sql = db();
  // Guests on the restaurant's wifi share one address, so its limit is roomy;
  // one table sending order after order is what gets stopped.
  const slow = "Too many orders from here in a few minutes. Please order with our staff.";
  // The practice site is roomier still, so a practice night is not cut short.
  const roomy = (await isPractice(sql)) ? 10 : 1;
  await countAttempt(sql, `table-ip:${await clientIp()}`, 40 * roomy, 10, slow);
  const place = body.mode === "walkIn" ? "counter" : String(body.table ?? "").toLowerCase().slice(0, 8);
  if (!(await tableKeyRight(sql, place, body.tableKey))) throw new ApiError(403, scanAgain);
  await countAttempt(sql, `table:${place}`, (body.mode === "walkIn" ? 30 : 8) * roomy, 10, slow);
  return placeInPersonOrder(sql, {
    mode: body.mode === "walkIn" ? "walkIn" : "dineIn",
    table: body.table,
    tableKey: body.tableKey,
    items: body.items,
    name: body.name,
    email: body.email,
    tipCents: body.tipCents,
    expectedTotalCents: body.expectedTotalCents,
    pay: body.pay,
    sourceId: body.sourceId,
    idempotencyKey: body.idempotencyKey,
    customerId: customer?.id,
    origin: siteOrigin(request),
  });
});
