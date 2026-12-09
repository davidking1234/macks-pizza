import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  changeStaffPassword,
  createStaff,
  customerFromToken,
  endSession,
  loginCustomer,
  loginStaff,
  registerCustomer,
  setActingRole,
  staffFromToken,
  updateStaff,
} from "./auth";
import type { Sql } from "./db";
import { closeTestDb, testDb } from "./testing";

let sql: Sql;
beforeEach(async () => {
  sql = await testDb();
});
afterAll(closeTestDb);

const ip = "203.0.113.5";

describe("staff sign-in", () => {
  it("signs in with the right password only", async () => {
    await createStaff(sql, { name: "Bob Moloney", username: "bob", role: "admin", password: "olive-4821-crust" });
    await expect(loginStaff(sql, { username: "bob", password: "wrong", ip })).rejects.toMatchObject({ status: 401 });
    const { token } = await loginStaff(sql, { username: " Bob ", password: "olive-4821-crust", ip });
    const user = await staffFromToken(sql, token);
    expect(user).toMatchObject({ name: "Bob Moloney", role: "admin", mustChangePassword: true });
    await endSession(sql, token);
    expect(await staffFromToken(sql, token)).toBeNull();
  });

  it("stores no passwords or session tokens in the clear", async () => {
    await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    const { token } = await loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip });
    const [staff] = await sql`select password_hash from staff`;
    const [session] = await sql`select token_hash from sessions`;
    expect(staff.password_hash).not.toContain("olive");
    expect(session.token_hash).not.toBe(token);
  });

  it("locks out after too many wrong tries", async () => {
    await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    for (let i = 0; i < 8; i++) await loginStaff(sql, { username: "bob", password: "nope", ip }).catch(() => {});
    await expect(loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip })).rejects.toMatchObject({ status: 429 });
  });

  it("lets an admin try a lower role but nobody a higher one", async () => {
    await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    await createStaff(sql, { name: "Kitchen", username: "kitchen", role: "employee", password: "kitchen-pass-1", isKitchen: true });
    const bob = (await staffFromToken(sql, (await loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip })).token))!;
    await setActingRole(sql, bob, "employee");
    const session = await sql`select token_hash from sessions where id = ${bob.sessionId}`;
    expect(session).toHaveLength(1);
    const kitchenLogin = await loginStaff(sql, { username: "kitchen", password: "kitchen-pass-1", ip });
    expect(kitchenLogin.days).toBeGreaterThan(200);
    const kitchen = (await staffFromToken(sql, kitchenLogin.token))!;
    await expect(setActingRole(sql, kitchen, "admin")).rejects.toMatchObject({ status: 403 });
  });

  it("changes a password and always keeps one admin", async () => {
    const id = await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    await expect(changeStaffPassword(sql, id, "wrong", "new-password-1")).rejects.toMatchObject({ status: 401 });
    await changeStaffPassword(sql, id, "olive-4821-crust", "new-password-1");
    await loginStaff(sql, { username: "bob", password: "new-password-1", ip });
    await expect(updateStaff(sql, id, { role: "employee" })).rejects.toThrow(/at least one admin/);
    await expect(updateStaff(sql, id, { active: false })).rejects.toThrow(/at least one admin/);
  });
});

describe("customer accounts", () => {
  it("registers, signs in and tidies the phone number", async () => {
    const { token } = await registerCustomer(sql, { email: "Pat@Example.com", name: "Pat Jones", phone: "6095550100", password: "pizza-night-1" });
    expect(await customerFromToken(sql, token)).toMatchObject({ email: "pat@example.com", phone: "(609) 555-0100" });
    await expect(registerCustomer(sql, { email: "pat@example.com", name: "Pat", password: "pizza-night-1" })).rejects.toThrow(/already an account/);
    await expect(loginCustomer(sql, { email: "pat@example.com", password: "nope", ip })).rejects.toMatchObject({ status: 401 });
    const again = await loginCustomer(sql, { email: "pat@example.com", password: "pizza-night-1", ip });
    expect(await customerFromToken(sql, again.token)).not.toBeNull();
  });
});
