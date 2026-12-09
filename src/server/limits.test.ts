import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Sql } from "./db";
import { checkLimit, noteAttempt } from "./limits";
import { closeTestDb, testDb } from "./testing";

let sql: Sql;

beforeEach(async () => {
  sql = await testDb();
});

afterAll(closeTestDb);

describe("limits", () => {
  it("lets an address through until it reaches the limit", async () => {
    await noteAttempt(sql, "card:1.2.3.4");
    await noteAttempt(sql, "card:1.2.3.4");
    await expect(checkLimit(sql, "card:1.2.3.4", 3, 30, "Too many")).resolves.toBeUndefined();

    await noteAttempt(sql, "card:1.2.3.4");
    await expect(checkLimit(sql, "card:1.2.3.4", 3, 30, "Too many")).rejects.toMatchObject({ status: 429, message: "Too many" });
  });

  it("counts each address on its own", async () => {
    for (let i = 0; i < 3; i += 1) await noteAttempt(sql, "card:1.2.3.4");
    await expect(checkLimit(sql, "card:5.6.7.8", 3, 30, "Too many")).resolves.toBeUndefined();
  });

  it("forgets attempts older than the window", async () => {
    for (let i = 0; i < 3; i += 1) await noteAttempt(sql, "card:1.2.3.4");
    await sql`update login_attempts set at = now() - interval '31 minutes'`;
    await expect(checkLimit(sql, "card:1.2.3.4", 3, 30, "Too many")).resolves.toBeUndefined();
  });
});
