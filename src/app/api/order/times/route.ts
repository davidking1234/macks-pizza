import { db } from "@/server/db";
import { pickupDays } from "@/server/orders";
import { route } from "@/server/request";

/** The days and pickup times open for an order of ?pies= pies. */
export const GET = route(async (request) => {
  const pies = Number(new URL(request.url).searchParams.get("pies") ?? 1);
  return pickupDays(db(), Number.isInteger(pies) && pies >= 0 && pies <= 50 ? pies : 1);
});
