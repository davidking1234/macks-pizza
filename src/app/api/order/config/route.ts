import { now } from "@/server/clock";
import { db } from "@/server/db";
import { paymentConfig } from "@/server/payments";
import { currentCustomer, route } from "@/server/request";
import { getSettings } from "@/server/settings";

/** What the ordering pages need before the customer starts. */
export const GET = route(async () => {
  const sql = db();
  const settings = await getSettings(sql);
  const current = await now(sql);
  const customer = await currentCustomer();
  return {
    practice: current.practice,
    onlineOrdering: settings.onlineOrdering && !settings.season.closed,
    closedMessage: settings.season.closed ? settings.season.banner : undefined,
    tipPercents: settings.tipPercents,
    maxPies: settings.maxPiesPerOnlineOrder,
    preorderDays: settings.preorderDays,
    cancelCutoffMinutes: settings.cancelCutoffMinutes,
    soldOut: settings.soldOut,
    payment: await paymentConfig(current.practice),
    customer: customer && { name: customer.name, email: customer.email, phone: customer.phone },
  };
});
