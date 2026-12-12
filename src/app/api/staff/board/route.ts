import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { isDay } from "@/lib/time";
import { now } from "@/server/clock";
import { db } from "@/server/db";
import { bad } from "@/server/errors";
import { dayVersion, loadDay, settleHeldOrders } from "@/server/orders";
import { requireStaff, route, sendEmailsAfterwards } from "@/server/request";
import { simulate } from "@/server/simulator";
import { SITE_STATUS_TAG } from "@/server/site-status";
import { pullSquareHoursIfDue } from "@/server/square-hours";

/** When this server last did the housekeeping below. Each one decides for itself whether anything is due. */
const chores = { at: 0 };
const CHORES_EVERY_MS = 60_000;

/**
 * The order board for a day. The board asks every few seconds with the
 * version it already has (`v`); when nothing changed the answer is tiny.
 */
export const GET = route(async (request) => {
  await requireStaff();
  const sql = db();
  const url = new URL(request.url);
  // On the practice site an open board keeps the simulated night moving.
  await simulate(sql);
  // An open board also retries any email that did not go out the first time.
  sendEmailsAfterwards();
  // The board asks every few seconds; the housekeeping only needs doing now and then.
  if (Date.now() - chores.at > CHORES_EVERY_MS) {
    chores.at = Date.now();
    after(async () => {
      // Pick up opening hours that were changed in Square.
      if (await pullSquareHoursIfDue(sql)) revalidateTag(SITE_STATUS_TAG, { expire: 0 });
      // And settle any checkout that never got a clear answer from the card company.
      await settleHeldOrders(sql).catch((error) => console.error("Could not settle held orders", error));
    });
  }
  const current = await now(sql);
  const date = url.searchParams.get("date") ?? current.date;
  if (!isDay(date)) throw bad("That day does not look right.");
  const known = url.searchParams.get("v");
  const [revision] = await sql`select updated_at::text as stamp from settings`;
  if (url.searchParams.get("settings") === revision.stamp && url.searchParams.get("seenDate") === date && known !== null && Number(known) === (await dayVersion(sql, date))) {
    return { same: true, now: { date: current.date, minutes: current.minutes, pretend: current.pretend } };
  }
  const day = await loadDay(sql, date, current);
  // A phone number may also appear in shorthand. Leave both in the single-ticket detail.
  for (const order of day.orders) {
    delete order.phone;
    delete order.rawText;
  }
  return day;
});
