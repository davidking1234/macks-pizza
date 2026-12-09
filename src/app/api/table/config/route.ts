import { now } from "@/server/clock";
import { db } from "@/server/db";
import { inPersonOrdering } from "@/server/orders";
import { paymentConfig } from "@/server/payments";
import { route } from "@/server/request";
import { getSettings } from "@/server/settings";
import { COUNTER, scanAgain, tableKeyRight } from "@/server/table-keys";

/**
 * Whether phones can order inside the restaurant now: ?mode=dineIn or walkIn,
 * with the table and the key from the code that was scanned.
 */
export const GET = route(async (request) => {
  const sql = db();
  const asked = new URL(request.url).searchParams;
  const mode = asked.get("mode") === "walkIn" ? "walkIn" : "dineIn";
  const settings = await getSettings(sql);
  const current = await now(sql);
  const state = inPersonOrdering(settings, current, mode);
  const place = mode === "walkIn" ? COUNTER : (asked.get("table") ?? "").toLowerCase();
  // An old or missing key is only worth mentioning when ordering is otherwise open.
  const rightCode = !state.open || (await tableKeyRight(sql, place, asked.get("k")));
  return {
    ...(rightCode ? state : { open: false, payOnPhone: false, payLater: false, message: scanAgain }),
    practice: current.practice,
    tipPercents: settings.tipPercents,
    soldOut: settings.soldOut,
    payment: await paymentConfig(current.practice),
  };
});
