import { now } from "@/server/clock";
import { db } from "@/server/db";
import { inPersonOrdering } from "@/server/orders";
import { paymentConfig } from "@/server/payments";
import { route } from "@/server/request";
import { getSettings } from "@/server/settings";

/** Whether phones can order inside the restaurant now: ?mode=dineIn or walkIn. */
export const GET = route(async (request) => {
  const sql = db();
  const mode = new URL(request.url).searchParams.get("mode") === "walkIn" ? "walkIn" : "dineIn";
  const settings = await getSettings(sql);
  const current = await now(sql);
  return {
    ...inPersonOrdering(settings, current, mode),
    practice: current.practice,
    tipPercents: settings.tipPercents,
    soldOut: settings.soldOut,
    payment: await paymentConfig(current.practice),
  };
});
