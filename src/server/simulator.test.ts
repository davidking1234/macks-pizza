import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { casts } from "@/lib/tour-cast";
import { boardBlocks, boardCounts } from "@/lib/board";
import { advancePretendTime, now } from "./clock";
import type { Sql } from "./db";
import { loadDay } from "./orders";
import { LAST_NAMES, resetPractice, sendPracticeOnlineOrder, simulate, startPracticeNight, updatePracticeNight } from "./simulator";
import { at, closeTestDb, FRIDAY, openAt, testDb } from "./testing";

let sql: Sql;
beforeEach(async () => {
  sql = await testDb();
  await openAt(sql, at(12, 0));
});
afterAll(closeTestDb);

describe("the practice night", () => {
  it("opens on a busy Friday with a full board in every state", async () => {
    await startPracticeNight(sql, { scenario: "busy", date: FRIDAY, minutes: at(18, 15) });
    const day = await loadDay(sql, FRIDAY);
    const counts = boardCounts(day);
    expect(day.orders.length).toBeGreaterThan(150);
    expect(counts.waiting).toBeGreaterThan(10);
    // The night is made up at random, so only a few are sure to be baking at any one minute.
    expect(counts.inOven).toBeGreaterThan(2);
    expect(counts.out).toBeGreaterThan(100);
    // Orders of every kind, online ones paid.
    expect(new Set(day.orders.map((order) => order.kind))).toEqual(new Set(["pickup", "dineIn", "walkIn"]));
    expect(day.orders.filter((order) => order.source === "online").every((order) => order.paid)).toBe(true);
    // Made-up pickup orders respect the block maximum like real ones.
    expect(Math.max(...boardBlocks(day).map((block) => block.pies))).toBeLessThanOrEqual(day.limits.max + 12);
    // Earlier orders are finished; later ones are not.
    const [handedOver] = await sql`select (done_at at time zone 'America/New_York')::date::text as day from orders where status = 'done' limit 1`;
    expect(handedOver.day).toBe(FRIDAY);
    expect(day.orders.filter((order) => order.time < at(17, 30)).every((order) => order.status === "done")).toBe(true);
    expect(day.orders.some((order) => order.time > at(18, 30) && order.status === "open")).toBe(true);
  });

  it("keeps moving as the clock runs: new orders arrive and pies come out", async () => {
    await startPracticeNight(sql, { scenario: "busy", date: FRIDAY, minutes: at(18, 15) });
    const before = await loadDay(sql, FRIDAY);
    await advancePretendTime(sql, 20);
    await simulate(sql);
    const after = await loadDay(sql, FRIDAY);
    expect((await now(sql)).minutes).toBeGreaterThanOrEqual(at(18, 35));
    expect(after.orders.length).toBeGreaterThan(before.orders.length);
    expect(boardCounts(after).out).toBeGreaterThan(boardCounts(before).out);
    expect(after.version).toBeGreaterThan(before.version);
  });

  it("can leave the kitchen to the person practising", async () => {
    await startPracticeNight(sql, { scenario: "quiet", date: FRIDAY, minutes: at(18, 15), autoKitchen: false });
    const before = boardCounts(await loadDay(sql, FRIDAY));
    await advancePretendTime(sql, 30);
    await simulate(sql);
    const after = boardCounts(await loadDay(sql, FRIDAY));
    expect(after.out).toBe(before.out);
    expect(after.waiting).toBeGreaterThan(before.waiting);
    await updatePracticeNight(sql, { autoOrders: false });
  });

  it("is much quieter on a quiet night, and reset wipes the board", async () => {
    await startPracticeNight(sql, { scenario: "quiet", date: FRIDAY, minutes: at(18, 15) });
    const quiet = (await loadDay(sql, FRIDAY)).orders.length;
    expect(quiet).toBeGreaterThan(10);
    expect(quiet).toBeLessThan(90);
    await resetPractice(sql);
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);
  });

  it("can send in one online order on request, for the tour", async () => {
    await startPracticeNight(sql, { scenario: "quiet", date: FRIDAY, minutes: at(18, 15), autoOrders: false, autoKitchen: false });
    const before = await loadDay(sql, FRIDAY);
    expect(await sendPracticeOnlineOrder(sql, "https://practice.example")).toBe(true);
    const after = await loadDay(sql, FRIDAY);
    expect(after.version).toBeGreaterThan(before.version);
    const added = after.orders.filter((order) => !before.orders.some((old) => old.id === order.id));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ source: "online", kind: "pickup", paid: true, name: "Dana Whitman" });
    expect(added[0].time).toBeGreaterThanOrEqual(at(18, 30));
    expect(added[0].items.filter((item) => item.pies > 0)).toHaveLength(2);

    // Like a real online order it leaves a confirmation email with a working link, and a line in its record.
    const [mail] = await sql<{ to_email: string; subject: string; body_text: string }[]>`select to_email, subject, body_text from emails where order_id = ${added[0].id}`;
    expect(mail.to_email).toBe("dana.whitman@example.com");
    expect(mail.subject).toContain("pickup number");
    const link = /https:\/\/practice\.example\/order\/([A-Z0-9]+)#k=(\S+)/.exec(mail.body_text);
    expect(link).not.toBeNull();
    const [row] = await sql<{ code: string }[]>`select code from orders where id = ${added[0].id}`;
    expect(link![1]).toBe(row.code);
    const record = await sql`select action from activity where order_id = ${added[0].id}`;
    expect(record.map((line) => line.action)).toEqual(["placed an online order"]);
  });

  it("gives a second tour its own online customer, none of them a name the night makes up", async () => {
    await startPracticeNight(sql, { scenario: "steady", date: FRIDAY, minutes: at(18, 15), autoOrders: false, autoKitchen: false });
    const before = await loadDay(sql, FRIDAY);
    for (const cast of casts) {
      expect(LAST_NAMES).not.toContain(cast.phone);
      expect(LAST_NAMES).not.toContain(cast.online.split(" ")[1]);
      expect(LAST_NAMES).not.toContain(cast.guest.split(" ")[1]);
    }
    expect(await sendPracticeOnlineOrder(sql, "", casts[1].online)).toBe(true);
    const added = (await loadDay(sql, FRIDAY)).orders.filter((order) => !before.orders.some((old) => old.id === order.id));
    expect(added[0].name).toBe("Sam Ortega");
    const [mail] = await sql<{ to_email: string }[]>`select to_email from emails where order_id = ${added[0].id}`;
    expect(mail.to_email).toBe("sam.ortega@example.com");
  });

  it("puts the online order in a time that staff have not closed", async () => {
    await startPracticeNight(sql, { scenario: "quiet", date: FRIDAY, minutes: at(18, 15), autoOrders: false, autoKitchen: false });
    await sql`insert into closed_blocks (service_date, block_min) values (${FRIDAY}, ${at(18, 35)})`;
    const before = await loadDay(sql, FRIDAY);
    expect(await sendPracticeOnlineOrder(sql)).toBe(true);
    const added = (await loadDay(sql, FRIDAY)).orders.filter((order) => !before.orders.some((old) => old.id === order.id));
    expect(added[0].time).toBeGreaterThanOrEqual(at(18, 40));
  });

  it("does nothing on the live site", async () => {
    await sql`update practice_clock set enabled = false`;
    await startPracticeNight(sql, { scenario: "busy", date: FRIDAY, minutes: at(18, 15) });
    await simulate(sql);
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);
  });
});
