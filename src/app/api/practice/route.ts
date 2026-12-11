import { revalidateTag } from "next/cache";
import { isDay } from "@/lib/time";
import { isCastOnlineName } from "@/lib/tour-cast";
import { advancePretendTime, clearPretendTime, now, setPretendRunning } from "@/server/clock";
import { db } from "@/server/db";
import { ApiError, bad } from "@/server/errors";
import { readJson, requireStaff, route, siteOrigin } from "@/server/request";
import { SITE_STATUS_TAG } from "@/server/site-status";
import { practiceState, resetPractice, sendPracticeOnlineOrder, simulate, startPracticeNight, stopPracticeNight, updatePracticeNight, type Scenario } from "@/server/simulator";

async function state() {
  const sql = db();
  const { practice, sim } = await practiceState(sql);
  if (!practice) throw new ApiError(404, "This is the live site. The practice tools are only on the practice site.");
  const current = await now(sql);
  // How long ago the pretend evening was set up, so the tour can tell one somebody is using from one left over.
  const [clock] = await sql<{ age: number | null }[]>`select extract(epoch from now() - set_at)::float8 as age from practice_clock`;
  return {
    practice,
    nightAgeMinutes: current.pretend && clock?.age != null ? Math.floor(clock.age / 60) : null,
    sim: sim && { scenario: sim.scenario, autoOrders: sim.autoOrders, autoKitchen: sim.autoKitchen },
    now: { date: current.date, minutes: current.minutes, pretend: current.pretend, running: current.running, speed: current.speed },
  };
}

/** The pretend clock and what the practice night is doing. */
export const GET = route(async () => {
  await requireStaff();
  return state();
});

const scenarios: Scenario[] = ["busy", "steady", "quiet"];
const speeds = [1, 2, 5, 10, 30, 60];

/**
 * Controls the practice site. `action` is one of:
 * start { scenario, date, minutes, speed?, autoKitchen?, autoOrders? },
 * update { scenario?, autoKitchen?, autoOrders? }, stop, reset,
 * clock { running?, speed? }, jump { minutes }, realTime,
 * onlineOrder { name? } (one made-up online order arrives now).
 */
export const POST = route(async (request) => {
  await requireStaff();
  await state();
  const sql = db();
  const body = await readJson(request);
  const speed = body.speed === undefined ? undefined : Number(body.speed);
  if (speed !== undefined && !speeds.includes(speed)) throw bad("Choose a speed from the list.");

  switch (body.action) {
    case "start": {
      const minutes = Number(body.minutes);
      if (!scenarios.includes(body.scenario as Scenario)) throw bad("Choose how busy the night is.");
      if (!isDay(body.date) || !Number.isInteger(minutes) || minutes < 0 || minutes > 1439) throw bad("Choose a day and time.");
      await startPracticeNight(sql, {
        scenario: body.scenario as Scenario,
        date: body.date,
        minutes,
        speed,
        autoKitchen: body.autoKitchen === undefined ? undefined : Boolean(body.autoKitchen),
        autoOrders: body.autoOrders === undefined ? undefined : Boolean(body.autoOrders),
      });
      // Starting a night can open the season, which the public pages show.
      revalidateTag(SITE_STATUS_TAG, { expire: 0 });
      break;
    }
    case "update":
      await simulate(sql);
      await updatePracticeNight(sql, {
        scenario: scenarios.includes(body.scenario as Scenario) ? (body.scenario as Scenario) : undefined,
        autoKitchen: body.autoKitchen === undefined ? undefined : Boolean(body.autoKitchen),
        autoOrders: body.autoOrders === undefined ? undefined : Boolean(body.autoOrders),
      });
      break;
    case "stop":
      await stopPracticeNight(sql);
      break;
    case "reset":
      await resetPractice(sql);
      break;
    case "clock":
      await simulate(sql);
      await setPretendRunning(sql, body.running === undefined ? (await now(sql)).running : Boolean(body.running), speed);
      break;
    case "jump": {
      const minutes = Number(body.minutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) throw bad("Jump ahead by 1 to 240 minutes.");
      await simulate(sql);
      await advancePretendTime(sql, minutes);
      await simulate(sql);
      break;
    }
    case "onlineOrder":
      // The tour says who its customer is; only its own made-up names are taken.
      if (!(await sendPracticeOnlineOrder(sql, siteOrigin(request), isCastOnlineName(body.name) ? body.name : undefined))) throw bad("There is no room left for an online order on this practice day. Start a new practice night first.");
      break;
    case "realTime":
      await stopPracticeNight(sql);
      await clearPretendTime(sql);
      break;
    default:
      throw bad("Unknown action.");
  }
  return state();
});
