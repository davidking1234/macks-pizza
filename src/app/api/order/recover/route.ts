import { db } from "@/server/db";
import { recoverCheckout } from "@/server/orders";
import { readJson, route } from "@/server/request";

/** Check a lost checkout response without sending payment again. Keep the private key out of URLs. */
export const POST = route(async (request) => {
  const body = await readJson(request);
  return recoverCheckout(db(), body.idempotencyKey);
});
