import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  changeStaffPassword,
  createStaff,
  customerFromToken,
  endSession,
  loginCustomer,
  loginStaff,
  registerCustomer,
  requestPasswordReset,
  resetPassword,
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

  it("has one shared sign-in on the practice site, and never on the real one", async () => {
    // A real site: the shared sign-in is refused, and nothing is created.
    await sql`update practice_clock set enabled = false`;
    await expect(loginStaff(sql, { username: "mackspizza", password: "password", ip })).rejects.toMatchObject({ status: 401 });
    expect(await sql`select 1 from staff where username = 'mackspizza'`).toHaveLength(0);

    // The practice site: it works the first time, as an admin with nothing to change.
    await sql`update practice_clock set enabled = true`;
    await expect(loginStaff(sql, { username: "mackspizza", password: "wrong", ip })).rejects.toMatchObject({ status: 401 });
    const { token } = await loginStaff(sql, { username: "mackspizza", password: "password", ip });
    expect(await staffFromToken(sql, token)).toMatchObject({ role: "admin", mustChangePassword: false, isKitchen: false });

    // Someone switches it off or demotes it on the Logins screen: signing in puts it right.
    await sql`update staff set active = false, role = 'employee' where username = 'mackspizza'`;
    const again = await loginStaff(sql, { username: "mackspizza", password: "password", ip });
    expect(await staffFromToken(sql, again.token)).toMatchObject({ role: "admin" });

    // Back on a real site, even an existing row does not sign in.
    await sql`update practice_clock set enabled = false`;
    await expect(loginStaff(sql, { username: "mackspizza", password: "password", ip })).rejects.toMatchObject({ status: 401 });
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

  it("holds the limit when many wrong tries arrive at once, without locking the person out elsewhere", async () => {
    await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    const tries = await Promise.allSettled(Array.from({ length: 40 }, () => loginStaff(sql, { username: "bob", password: "nope", ip })));
    const wrong = tries.filter((result) => result.status === "rejected" && result.reason.status === 401);
    expect(wrong.length).toBeLessThanOrEqual(8);
    // Bob, signing in from the restaurant, is not shut out by a stranger's guessing somewhere else.
    await expect(loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip: "198.51.100.7" })).resolves.toHaveProperty("token");
  });

  it("does not count right passwords towards the limit", async () => {
    await createStaff(sql, { name: "Kitchen", username: "kitchen", role: "employee", password: "olive-4821-crust-heron", isKitchen: true });
    for (let i = 0; i < 12; i++) await loginStaff(sql, { username: "kitchen", password: "olive-4821-crust-heron", ip });
    await expect(loginStaff(sql, { username: "kitchen", password: "olive-4821-crust-heron", ip })).resolves.toHaveProperty("token");
  });

  it("signs every other device out when a password is changed", async () => {
    const id = await createStaff(sql, { name: "Bob", username: "bob", role: "admin", password: "olive-4821-crust" });
    const tablet = await loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip });
    const phone = await loginStaff(sql, { username: "bob", password: "olive-4821-crust", ip });
    const here = (await staffFromToken(sql, phone.token))!;
    await changeStaffPassword(sql, id, "olive-4821-crust", "new-password-1", here.sessionId);
    expect(await staffFromToken(sql, tablet.token)).toBeNull();
    expect(await staffFromToken(sql, phone.token)).not.toBeNull();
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

describe("a forgotten password", () => {
  const origin = "https://example.test";
  const account = { email: "casey@example.com", name: "Casey Mack", password: "pizza-pie-1" };

  /** The secret in the newest emailed link. */
  async function emailedToken(): Promise<string> {
    const [email] = await sql<{ to_email: string; body_text: string }[]>`select to_email, body_text from emails order by created_at desc limit 1`;
    expect(email.to_email).toBe(account.email);
    return /\/account\?reset=([A-Za-z0-9_-]+)/.exec(email.body_text)![1];
  }

  it("emails a link that sets a new password once, and signs other devices out", async () => {
    const old = await registerCustomer(sql, account);
    expect(await requestPasswordReset(sql, { email: " Casey@Example.com ", origin })).toBe(true);
    const token = await emailedToken();

    await expect(resetPassword(sql, { token, password: "short" })).rejects.toThrow(/8 characters/);
    const session = await resetPassword(sql, { token, password: "pizza-pie-2" });
    expect((await customerFromToken(sql, session.token))?.email).toBe(account.email);
    expect(await customerFromToken(sql, old.token)).toBeNull();
    await expect(loginCustomer(sql, { email: account.email, password: "pizza-pie-1", ip })).rejects.toMatchObject({ status: 401 });
    await loginCustomer(sql, { email: account.email, password: "pizza-pie-2", ip });

    // The link works once.
    await expect(resetPassword(sql, { token, password: "pizza-pie-3" })).rejects.toThrow(/used or is more than an hour old/);
  });

  it("stores only a fingerprint of the link, and refuses a made-up or old one", async () => {
    await registerCustomer(sql, account);
    await requestPasswordReset(sql, { email: account.email, origin });
    const token = await emailedToken();
    const [row] = await sql<{ token_hash: string }[]>`select token_hash from password_resets`;
    expect(row.token_hash).not.toContain(token);

    await expect(resetPassword(sql, { token: "made-up", password: "pizza-pie-2" })).rejects.toMatchObject({ status: 400 });
    await sql`update password_resets set expires_at = now() - interval '1 minute'`;
    await expect(resetPassword(sql, { token, password: "pizza-pie-2" })).rejects.toThrow(/hour old/);
    await loginCustomer(sql, { email: account.email, password: "pizza-pie-1", ip });
  });

  it("uses one link at most when it is sent twice at the same moment", async () => {
    await registerCustomer(sql, account);
    await requestPasswordReset(sql, { email: account.email, origin });
    const token = await emailedToken();
    const results = await Promise.allSettled([
      resetPassword(sql, { token, password: "pizza-pie-2" }),
      resetPassword(sql, { token, password: "pizza-pie-3" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("writes nothing for an email with no account, and at most three links an hour", async () => {
    expect(await requestPasswordReset(sql, { email: "nobody@example.com", origin })).toBe(false);
    expect(await sql`select 1 from emails`).toHaveLength(0);

    await registerCustomer(sql, account);
    for (let go = 0; go < 5; go += 1) await requestPasswordReset(sql, { email: account.email, origin });
    expect(await sql`select 1 from emails`).toHaveLength(3);
    // A new link does not stop an earlier one working, but using one ends them all.
    const token = await emailedToken();
    await resetPassword(sql, { token, password: "pizza-pie-2" });
    expect(await sql`select 1 from password_resets where used_at is null`).toHaveLength(0);
  });
});
