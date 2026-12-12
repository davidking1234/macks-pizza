import { updateCustomer } from "@/server/auth";
import { now } from "@/server/clock";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { listCustomerOrders } from "@/server/orders";
import { currentCustomer, readJson, route } from "@/server/request";

/** The signed-in customer and their orders. `customer` is null when signed out. */
export const GET = route(async () => {
  const customer = await currentCustomer();
  if (!customer) return { customer: null, orders: [] };
  const sql = db();
  const current = await now(sql);
  return {
    today: current.date,
    customer: { name: customer.name, email: customer.email, phone: customer.phone },
    orders: await listCustomerOrders(sql, customer.id, current),
  };
});

/** Changes `name`, `phone`, or the password (`currentPassword` and `newPassword`). */
export const POST = route(async (request) => {
  const customer = await currentCustomer();
  if (!customer) throw new ApiError(401, "Please sign in.");
  const body = await readJson(request);
  await updateCustomer(db(), customer.id, body, customer.sessionId);
  return { ok: true };
});
