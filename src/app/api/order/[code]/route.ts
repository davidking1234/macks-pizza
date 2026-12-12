import { db } from "@/server/db";
import { bad } from "@/server/errors";
import { cancelByCustomer, claimOrder, getCustomerOrder } from "@/server/orders";
import { currentCustomer, readJson, route } from "@/server/request";

type Context = { params: Promise<{ code: string }> };

/** An order for its customer. Accept old emailed links as well as the private header and signed-in accounts. */
export const GET = route<Context>(async (request, context) => {
  const { code } = await context.params;
  const customer = await currentCustomer();
  const token = request.headers.get("X-Order-Key") ?? new URL(request.url).searchParams.get("k") ?? undefined;
  // A signed-in customer opening their order's own link adds it to their account.
  if (customer && token) await claimOrder(db(), code, token, customer.id);
  return { order: await getCustomerOrder(db(), code, { token, customerId: customer?.id }) };
});

/** `{ action: "cancel", k }` cancels and refunds, while that is still allowed. */
export const POST = route<Context>(async (request, context) => {
  const { code } = await context.params;
  const body = await readJson(request);
  if (body.action !== "cancel") throw bad("Unknown action.");
  const customer = await currentCustomer();
  return { order: await cancelByCustomer(db(), code, { token: body.k ? String(body.k) : undefined, customerId: customer?.id }) };
});
