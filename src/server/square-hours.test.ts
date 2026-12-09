import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "@/lib/settings";
import type { Sql } from "./db";
import { getSettings } from "./settings";
import { fromSquarePeriods, pullSquareHoursIfDue, pushSquareHoursIfConnected, squareHoursState, toSquarePeriods } from "./square-hours";
import { at, closeTestDb, openAt, testDb } from "./testing";

let sql: Sql;
beforeEach(async () => {
  sql = await testDb();
  await openAt(sql, at(17, 0));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(closeTestDb);

const squareWeek = [
  { day_of_week: "FRI", start_local_time: "16:00:00", end_local_time: "20:00:00" },
  { day_of_week: "SAT", start_local_time: "11:30:00", end_local_time: "20:00:00" },
  { day_of_week: "SUN", start_local_time: "11:30:00", end_local_time: "20:00:00" },
];

/** A pretend Square that remembers the hours it is sent. */
function pretendSquare(periods = squareWeek) {
  const state = { periods, calls: [] as string[] };
  vi.stubEnv("SQUARE_ACCESS_TOKEN", "test-token");
  vi.stubEnv("SQUARE_LOCATION_ID", "LOC1");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    state.calls.push(`${init.method} ${new URL(url).host}${new URL(url).pathname}`);
    if (init.method === "PUT") state.periods = JSON.parse(String(init.body)).location.business_hours.periods;
    return new Response(JSON.stringify({ location: { id: "LOC1", business_hours: { periods: state.periods } } }));
  });
  return state;
}

describe("opening hours and Square", () => {
  it("reads Square's week, Sunday first, and writes ours back the same way", () => {
    const week = fromSquarePeriods(squareWeek);
    expect(week).toEqual([{ open: 690, close: 1200 }, null, null, null, null, { open: 960, close: 1200 }, { open: 690, close: 1200 }]);
    expect(toSquarePeriods(week)).toEqual([squareWeek[2], squareWeek[0], squareWeek[1]]);
  });

  it("does nothing while Square is not connected", async () => {
    expect(await squareHoursState(sql)).toMatchObject({ connected: false });
    expect(await pullSquareHoursIfDue(sql)).toBe(false);
    expect(await pushSquareHoursIfConnected(sql)).toEqual({ sent: false });
  });

  it("copies hours changed in Square, at most once every ten minutes, in test mode on the practice site", async () => {
    const pretend = pretendSquare();
    expect(await squareHoursState(sql)).toMatchObject({ connected: true, differs: true });
    expect(await pullSquareHoursIfDue(sql)).toBe(true);
    expect((await getSettings(sql)).weeklyHours[5]).toEqual({ open: 960, close: 1200 });
    expect((await getSettings(sql)).weeklyHours[1]).toBeNull();
    const calls = pretend.calls.length;
    expect(await pullSquareHoursIfDue(sql)).toBe(false);
    expect(pretend.calls.length).toBe(calls);
    // A practice database only ever talks to Square's test system.
    expect(pretend.calls.every((call) => call.includes("connect.squareupsandbox.com"))).toBe(true);
  });

  it("sends hours saved on the site to Square", async () => {
    const pretend = pretendSquare();
    expect(await pushSquareHoursIfConnected(sql)).toEqual({ sent: true });
    expect(fromSquarePeriods(pretend.periods)).toEqual(defaultSettings.weeklyHours);
    expect(await squareHoursState(sql)).toMatchObject({ connected: true, differs: false });
  });

  it("never uses a live Square key on a practice database", async () => {
    pretendSquare();
    vi.stubEnv("SQUARE_ENVIRONMENT", "production");
    expect(await squareHoursState(sql)).toMatchObject({ connected: false });
  });
  it("does not close the whole week because Square has no hours set", async () => {
    pretendSquare([]);
    expect(await pullSquareHoursIfDue(sql)).toBe(false);
    expect((await getSettings(sql)).weeklyHours).toEqual(defaultSettings.weeklyHours);
  });

  it("sends hours that did not reach Square the first time, instead of taking Square's old ones", async () => {
    const pretend = pretendSquare();
    const working = globalThis.fetch;
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ errors: [{ category: "API_ERROR" }] }), { status: 500 }));
    expect(await pushSquareHoursIfConnected(sql)).toMatchObject({ sent: false });
    expect((await getSettings(sql)).squareHoursUnsent).toBe(true);

    vi.stubGlobal("fetch", working);
    await sql`update settings set data = jsonb_set(data, '{squareHoursCheckedAt}', '""')`;
    expect(await pullSquareHoursIfDue(sql)).toBe(false);
    // The site kept its hours and Square now has them.
    expect((await getSettings(sql)).weeklyHours).toEqual(defaultSettings.weeklyHours);
    expect((await getSettings(sql)).squareHoursUnsent).toBe(false);
    expect(fromSquarePeriods(pretend.periods)).toEqual(defaultSettings.weeklyHours);
  });
});
