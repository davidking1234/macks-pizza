import { addDays, isDay } from "@/lib/time";
import { now } from "@/server/clock";
import { db } from "@/server/db";
import { salesReport } from "@/server/reports";
import { requireStaff, route } from "@/server/request";

/** Sales by day between ?from= and ?to= (the last 7 days by default). */
export const GET = route(async (request) => {
  await requireStaff("admin");
  const params = new URL(request.url).searchParams;
  const today = (await now(db())).date;
  const to = isDay(params.get("to")) ? (params.get("to") as string) : today;
  const from = isDay(params.get("from")) ? (params.get("from") as string) : addDays(to, -6);
  return salesReport(db(), from, to);
});
