/**
 * Signing in, for staff and for customers.
 *
 * A session is a random token in an httpOnly cookie. Only its SHA-256 is
 * stored, so a copy of the database cannot be used to sign in.
 */

import { PRACTICE_LOGIN } from "@/lib/practice-login";
import { isPractice } from "./clock";
import { saveEmail } from "./emails";
import { ApiError, bad } from "./errors";
import type { Db } from "./db";
import { hashPassword, hashToken, newToken, verifyPassword } from "./passwords";

export type Role = "employee" | "manager" | "admin";
export const roles: Role[] = ["employee", "manager", "admin"];
const rank: Record<Role, number> = { employee: 1, manager: 2, admin: 3 };

export function roleAtLeast(role: Role, needed: Role): boolean {
  return rank[role] >= rank[needed];
}

export interface StaffUser {
  id: string;
  sessionId: string;
  name: string;
  username: string;
  /** The role in force: the real one, or a lower one being tried out. */
  role: Role;
  realRole: Role;
  isKitchen: boolean;
  mustChangePassword: boolean;
}

export interface CustomerUser {
  id: string;
  sessionId: string;
  email: string;
  name: string;
  phone?: string;
}

const STAFF_DAYS = 30;
/** Kitchen devices stay signed in for the season. */
const KITCHEN_DAYS = 240;
const CUSTOMER_DAYS = 90;
interface AttemptLimit {
  key: string;
  limit: number;
  minutes: number;
}

/**
 * The limits on sign-in tries. One person at one address gets 8 tries in 15
 * minutes. An address gets more, because a whole restaurant can share one.
 * A name gets a generous hourly limit from anywhere, which slows guessing
 * from many addresses without letting a stranger lock someone out with a
 * few wrong tries.
 */
function signInLimits(kind: "staff" | "customer", name: string, ip: string): AttemptLimit[] {
  return [
    { key: `${kind}:${name}@${ip}`, limit: 8, minutes: 15 },
    { key: `ip:${ip}`, limit: 30, minutes: 15 },
    { key: `${kind}:${name}`, limit: 60, minutes: 60 },
  ];
}

/**
 * Notes a sign-in try and then counts. The try is written down before it is
 * counted, so many tries sent at the same moment cannot slip past the limit.
 * Returns the notes made, which are taken back when the password was right.
 */
async function noteTry(sql: Db, limits: AttemptLimit[]): Promise<string[]> {
  const ids: string[] = [];
  for (const { key } of limits) {
    const [row] = await sql<{ id: string }[]>`insert into login_attempts (key) values (${key}) returning id::text as id`;
    ids.push(row.id);
  }
  for (const { key, limit, minutes } of limits) {
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int as count from login_attempts where key = ${key} and at > now() - make_interval(mins => ${minutes})`;
    if (row.count > limit) throw new ApiError(429, "Too many tries. Please wait 15 minutes and try again.");
  }
  return ids;
}

async function forgetTries(sql: Db, ids: string[]): Promise<void> {
  await sql`delete from login_attempts where id::text = any(${ids})`;
  await sql`delete from login_attempts where at < now() - interval '1 day'`;
}

async function startSession(
  sql: Db,
  who: { staffId?: string; customerId?: string },
  days: number,
): Promise<{ token: string; days: number }> {
  const token = newToken();
  await sql`
    insert into sessions (token_hash, staff_id, customer_id, expires_at)
    values (${hashToken(token)}, ${who.staffId ?? null}, ${who.customerId ?? null}, now() + make_interval(days => ${days}))`;
  await sql`delete from sessions where expires_at < now()`;
  return { token, days };
}

export async function endSession(sql: Db, token: string): Promise<void> {
  await sql`delete from sessions where token_hash = ${hashToken(token)}`;
}

// Staff

export function cleanUsername(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

export function checkPassword(value: unknown): string {
  const password = String(value ?? "");
  if (password.length < 8) throw bad("Passwords need at least 8 characters.");
  if (password.length > 200) throw bad("That password is too long.");
  return password;
}

export async function loginStaff(
  sql: Db,
  input: { username: unknown; password: unknown; ip: string },
): Promise<{ token: string; days: number }> {
  const username = cleanUsername(input.username);
  const password = String(input.password ?? "");
  const tries = await noteTry(sql, signInLimits("staff", username, input.ip));

  // The shared practice sign-in does not exist on the real site, whatever the database holds.
  const shared = username === PRACTICE_LOGIN.username;
  if (shared && !(await isPractice(sql))) throw new ApiError(401, "That username and password do not match.");

  let [staff] = await sql<{ id: string; password_hash: string; is_kitchen: boolean }[]>`
    select id, password_hash, is_kitchen from staff where username = ${username} and active`;
  if (!staff || !(await verifyPassword(password, staff.password_hash))) {
    if (!shared || password !== PRACTICE_LOGIN.password) throw new ApiError(401, "That username and password do not match.");
    // On the practice site it is made on first use, and put right again if someone changed it.
    [staff] = await sql<{ id: string; password_hash: string; is_kitchen: boolean }[]>`
      insert into staff (name, username, role, is_kitchen, password_hash, must_change_password)
      values (${PRACTICE_LOGIN.name}, ${username}, 'admin', false, ${await hashPassword(password)}, false)
      on conflict (username) do update set password_hash = excluded.password_hash, role = 'admin',
        is_kitchen = false, must_change_password = false, active = true
      returning id, password_hash, is_kitchen`;
  }
  await forgetTries(sql, tries);
  return startSession(sql, { staffId: staff.id }, staff.is_kitchen ? KITCHEN_DAYS : STAFF_DAYS);
}

export async function staffFromToken(sql: Db, token: string | undefined): Promise<StaffUser | null> {
  if (!token) return null;
  const [row] = await sql<
    {
      session_id: string;
      id: string;
      name: string;
      username: string;
      role: Role;
      acting_role: Role | null;
      is_kitchen: boolean;
      must_change_password: boolean;
    }[]
  >`
    select s.id as session_id, st.id, st.name, st.username, st.role, s.acting_role, st.is_kitchen, st.must_change_password
    from sessions s join staff st on st.id = s.staff_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now() and st.active`;
  if (!row) return null;
  // Someone can try out a lower role, never a higher one.
  const acting = row.acting_role && rank[row.acting_role] <= rank[row.role] ? row.acting_role : row.role;
  return {
    id: row.id,
    sessionId: row.session_id,
    name: row.name,
    username: row.username,
    role: acting,
    realRole: row.role,
    isKitchen: row.is_kitchen,
    mustChangePassword: row.must_change_password,
  };
}

/** Try the site as a lower role. Null goes back to the person's own role. */
export async function setActingRole(sql: Db, user: StaffUser, role: Role | null): Promise<void> {
  if (role && !roles.includes(role)) throw bad("Unknown role.");
  if (role && rank[role] > rank[user.realRole]) throw new ApiError(403, "You cannot switch to a higher role.");
  await sql`update sessions set acting_role = ${role} where id = ${user.sessionId}`;
}

/** Changes a password and signs the person out everywhere else (`keepSessionId` is the screen they are on). */
export async function changeStaffPassword(sql: Db, staffId: string, current: unknown, next: unknown, keepSessionId?: string): Promise<void> {
  const [staff] = await sql<{ password_hash: string }[]>`select password_hash from staff where id = ${staffId}`;
  if (!staff || !(await verifyPassword(String(current ?? ""), staff.password_hash))) {
    throw new ApiError(401, "Your current password is not right.");
  }
  await sql`
    update staff set password_hash = ${await hashPassword(checkPassword(next))}, must_change_password = false
    where id = ${staffId}`;
  await sql`delete from sessions where staff_id = ${staffId} and id::text <> ${keepSessionId ?? ""}`;
}

export interface StaffRecord {
  id: string;
  name: string;
  username: string;
  role: Role;
  isKitchen: boolean;
  active: boolean;
  mustChangePassword: boolean;
}

export async function listStaff(sql: Db): Promise<StaffRecord[]> {
  const rows = await sql<
    { id: string; name: string; username: string; role: Role; is_kitchen: boolean; active: boolean; must_change_password: boolean }[]
  >`select id, name, username, role, is_kitchen, active, must_change_password from staff order by is_kitchen desc, name`;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    username: row.username,
    role: row.role,
    isKitchen: row.is_kitchen,
    active: row.active,
    mustChangePassword: row.must_change_password,
  }));
}

export async function createStaff(
  sql: Db,
  input: { name: unknown; username: unknown; role: unknown; password: unknown; isKitchen?: boolean; mustChangePassword?: boolean },
): Promise<string> {
  const name = String(input.name ?? "").trim();
  const username = cleanUsername(input.username);
  const role = input.role as Role;
  if (!name) throw bad("Please give a name.");
  if (!/^[a-z0-9._-]{2,40}$/.test(username)) throw bad("Usernames use letters, numbers, dots and dashes only.");
  if (!roles.includes(role)) throw bad("Please choose a role.");
  const [taken] = await sql`select 1 from staff where username = ${username}`;
  if (taken) throw bad("That username is already taken.");
  const [row] = await sql<{ id: string }[]>`
    insert into staff (name, username, role, is_kitchen, password_hash, must_change_password)
    values (${name}, ${username}, ${role}, ${input.isKitchen ?? false}, ${await hashPassword(checkPassword(input.password))},
            ${input.mustChangePassword ?? true})
    returning id`;
  return row.id;
}

export async function updateStaff(
  sql: Db,
  id: string,
  changes: { name?: unknown; role?: unknown; active?: unknown; password?: unknown },
): Promise<void> {
  const [staff] = await sql<{ id: string; role: Role; active: boolean }[]>`select id, role, active from staff where id = ${id}`;
  if (!staff) throw new ApiError(404, "That login no longer exists.");

  const nextRole = changes.role === undefined ? staff.role : (changes.role as Role);
  const nextActive = changes.active === undefined ? staff.active : Boolean(changes.active);
  if (!roles.includes(nextRole)) throw bad("Please choose a role.");
  if (staff.role === "admin" && staff.active && (nextRole !== "admin" || !nextActive)) {
    const [others] = await sql<{ count: number }[]>`
      select count(*)::int as count from staff where role = 'admin' and active and id <> ${id}`;
    if (others.count === 0) throw bad("There has to be at least one admin.");
  }

  if (changes.name !== undefined) {
    const name = String(changes.name).trim();
    if (!name) throw bad("Please give a name.");
    await sql`update staff set name = ${name} where id = ${id}`;
  }
  await sql`update staff set role = ${nextRole}, active = ${nextActive} where id = ${id}`;
  if (changes.password !== undefined) {
    await sql`
      update staff set password_hash = ${await hashPassword(checkPassword(changes.password))}, must_change_password = true
      where id = ${id}`;
    await sql`delete from sessions where staff_id = ${id}`;
  }
  if (!nextActive) await sql`delete from sessions where staff_id = ${id}`;
}

// Customers

export function cleanEmail(value: unknown): string {
  const email = String(value ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) throw bad("Please enter a valid email address.");
  return email;
}

export function cleanPhone(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits.length !== 10) throw bad("Please enter a 10 digit phone number.");
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function cleanName(value: unknown): string {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) throw bad("Please enter a name for the order.");
  if (name.length > 60) throw bad("That name is too long.");
  return name;
}

export async function registerCustomer(
  sql: Db,
  input: { email: unknown; name: unknown; phone?: unknown; password: unknown },
): Promise<{ token: string; days: number; customerId: string }> {
  const email = cleanEmail(input.email);
  const name = cleanName(input.name);
  const phone = input.phone ? cleanPhone(input.phone) : null;
  const password = checkPassword(input.password);
  const [taken] = await sql`select 1 from customers where email = ${email}`;
  if (taken) throw bad("There is already an account with that email. Try signing in.");
  const [row] = await sql<{ id: string }[]>`
    insert into customers (email, name, phone, password_hash)
    values (${email}, ${name}, ${phone}, ${await hashPassword(password)}) returning id`;
  // Earlier guest orders do not join the account by email alone: anyone can
  // type an email address. An order joins when its owner opens its link
  // while signed in (see claimOrder in orders.ts).
  return { ...(await startSession(sql, { customerId: row.id }, CUSTOMER_DAYS)), customerId: row.id };
}

export async function loginCustomer(
  sql: Db,
  input: { email: unknown; password: unknown; ip: string },
): Promise<{ token: string; days: number }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  const tries = await noteTry(sql, signInLimits("customer", email.slice(0, 200), input.ip));
  const [customer] = await sql<{ id: string; password_hash: string }[]>`
    select id, password_hash from customers where email = ${email}`;
  if (!customer || !(await verifyPassword(String(input.password ?? ""), customer.password_hash))) {
    throw new ApiError(401, "That email and password do not match.");
  }
  await forgetTries(sql, tries);
  return startSession(sql, { customerId: customer.id }, CUSTOMER_DAYS);
}

export async function customerFromToken(sql: Db, token: string | undefined): Promise<CustomerUser | null> {
  if (!token) return null;
  const [row] = await sql<{ session_id: string; id: string; email: string; name: string; phone: string | null }[]>`
    select s.id as session_id, c.id, c.email, c.name, c.phone
    from sessions s join customers c on c.id = s.customer_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`;
  if (!row) return null;
  return { id: row.id, sessionId: row.session_id, email: row.email, name: row.name, phone: row.phone ?? undefined };
}

export async function updateCustomer(
  sql: Db,
  id: string,
  changes: { name?: unknown; phone?: unknown; currentPassword?: unknown; newPassword?: unknown },
  keepSessionId?: string,
): Promise<void> {
  if (changes.name !== undefined) await sql`update customers set name = ${cleanName(changes.name)} where id = ${id}`;
  if (changes.phone !== undefined) {
    await sql`update customers set phone = ${changes.phone ? cleanPhone(changes.phone) : null} where id = ${id}`;
  }
  if (changes.newPassword !== undefined) {
    const [customer] = await sql<{ password_hash: string }[]>`select password_hash from customers where id = ${id}`;
    if (!customer || !(await verifyPassword(String(changes.currentPassword ?? ""), customer.password_hash))) {
      throw new ApiError(401, "Your current password is not right.");
    }
    await sql`update customers set password_hash = ${await hashPassword(checkPassword(changes.newPassword))} where id = ${id}`;
    // A new password signs every other device out.
    await sql`delete from sessions where customer_id = ${id} and id::text <> ${keepSessionId ?? ""}`;
  }
}

// A forgotten password

const RESET_MINUTES = 60;

/**
 * Emails a link for choosing a new password, if there is an account with
 * that email. The answer is the same either way, so this cannot be used to
 * find out who has an account. Returns whether a link was written (for tests).
 */
export async function requestPasswordReset(sql: Db, input: { email: unknown; origin: string }): Promise<boolean> {
  const email = cleanEmail(input.email);
  const [customer] = await sql<{ id: string; name: string }[]>`select id, name from customers where email = ${email}`;
  if (!customer) return false;
  // At most three links an hour to one address, however many places ask.
  const [recent] = await sql<{ count: number }[]>`
    select count(*)::int as count from password_resets where customer_id = ${customer.id} and created_at > now() - interval '1 hour'`;
  if (recent.count >= 3) return false;

  const token = newToken();
  await sql`delete from password_resets where expires_at < now() - interval '1 day'`;
  await sql`
    insert into password_resets (token_hash, customer_id, expires_at)
    values (${hashToken(token)}, ${customer.id}, now() + make_interval(mins => ${RESET_MINUTES}))`;
  await saveEmail(sql, {
    to: email,
    subject: "Choose a new password for your Mack's account",
    body:
      `Hi ${customer.name},\n\nSomeone asked to choose a new password for your Mack's Pizza account. ` +
      `If that was you, open this link within the hour:\n\n${input.origin}/account?reset=${token}\n\n` +
      `If it was not you, you can ignore this email. Your password stays as it is.\n\nMack's Pizza of Stone Harbor\n`,
  });
  return true;
}

/** Sets the new password from an emailed link, signs out every device, and signs this one in. */
export async function resetPassword(sql: Db, input: { token: unknown; password: unknown }): Promise<{ token: string; days: number }> {
  const password = checkPassword(input.password);
  const expired = "That link has been used or is more than an hour old. Please ask for a new one.";
  // Claiming the link and using it are one step, so it cannot be used twice at once.
  const [reset] = await sql<{ customer_id: string }[]>`
    update password_resets set used_at = now()
    where token_hash = ${hashToken(String(input.token ?? ""))} and used_at is null and expires_at > now()
    returning customer_id`;
  if (!reset) throw bad(expired);
  await sql`update customers set password_hash = ${await hashPassword(password)} where id = ${reset.customer_id}`;
  await sql`delete from sessions where customer_id = ${reset.customer_id}`;
  // Any other link still waiting for this customer is dead too.
  await sql`update password_resets set used_at = now() where customer_id = ${reset.customer_id} and used_at is null`;
  return startSession(sql, { customerId: reset.customer_id }, CUSTOMER_DAYS);
}
