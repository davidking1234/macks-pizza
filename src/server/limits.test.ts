import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Sql } from "./db";
import { countAttempt } from "./limits";
import { closeTestDb, testDb } from "./testing";

let sql: Sql;

beforeEach(async () => {
  sql = await testDb();
});

afterAll(closeTestDb);

const go = (key = "card:1.2.3.4") => countAttempt(sql, key, 3, 30, "Too many");

describe("limits", () => {
  it("lets an address through until it passes the limit", async () => {
    for (let i = 0; i < 3; i += 1) await expect(go()).resolves.toBeUndefined();
    await expect(go()).rejects.toMatchObject({ status: 429, message: "Too many" });
  });

  it("counts each address on its own", async () => {
    for (let i = 0; i < 3; i += 1) await go();
    await expect(go("card:5.6.7.8")).resolves.toBeUndefined();
  });

  it("forgets what is older than the window", async () => {
    for (let i = 0; i < 3; i += 1) await go();
    await sql`update login_attempts set at = now() - interval '31 minutes'`;
    await expect(go()).resolves.toBeUndefined();
  });

  it("holds when many requests arrive at the same moment", async () => {
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => go()));
    // A burst never gets more through than the limit (and usually gets nothing).
    expect(results.filter((result) => result.status === "fulfilled").length).toBeLessThanOrEqual(3);
    await expect(go()).rejects.toMatchObject({ status: 429 });
  });
});
