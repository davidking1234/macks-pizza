/**
 * Helpers for route handlers: who is asking, reading the request, and
 * turning errors into answers.
 */

import { cookies, headers } from "next/headers";
import { after, connection } from "next/server";
import { customerFromToken, roleAtLeast, staffFromToken, type CustomerUser, type Role, type StaffUser } from "./auth";
import { db, hasDatabase } from "./db";
import { emailSending, sendWaitingEmails } from "./email-send";
import { siteUrl } from "@/lib/site-url";
import { ApiError, bad } from "./errors";

export const STAFF_COOKIE = "macks_staff";
export const CUSTOMER_COOKIE = "macks_customer";

type Handler<Context> = (request: Request, context: Context) => Promise<unknown>;

/**
 * Wraps a route handler. Whatever it returns is sent as JSON; an ApiError is
 * sent as `{ error }` with its status; anything else is logged and hidden.
 */
export function route<Context = unknown>(handler: Handler<Context>) {
  return async (request: Request, context: Context): Promise<Response> => {
    // Everything here depends on the moment it is asked, so never prerender it.
    // (This stays outside the try: the build stops here on purpose.)
    await connection();
    try {
      if (!hasDatabase()) throw new ApiError(503, "This site is not connected to its database yet.");
      if (request.method !== "GET" && request.method !== "HEAD") await checkSameSite(request);
      const result = await handler(request, context);
      // A change may have written an email to a customer: send it once the answer has gone.
      if (request.method !== "GET" && request.method !== "HEAD") sendEmailsAfterwards();
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json({ error: error.message, ...error.extra }, { status: error.status });
      }
      console.error(error);
      return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
    }
  };
}

/**
 * Where this site lives, for the links in emails. The address set for the
 * site wins; otherwise it is wherever the request came in.
 */
export function siteOrigin(request: Request): string {
  return process.env.NEXT_PUBLIC_SITE_URL ? siteUrl() : new URL(request.url).origin;
}

/** After the answer is sent, send any emails waiting to go out (when the email service is connected). */
export function sendEmailsAfterwards(): void {
  if (!emailSending().on) return;
  after(async () => {
    try {
      await sendWaitingEmails(db());
    } catch (error) {
      console.error("Could not send waiting emails", error);
    }
  });
}

/** Changes must come from our own pages, not from a form on another site. */
async function checkSameSite(request: Request): Promise<void> {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError(403, "This request did not come from the site.");
  }
  if (host && originHost !== host) throw new ApiError(403, "This request did not come from the site.");
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw bad("The request could not be read.");
}

export async function clientIp(): Promise<string> {
  const list = await headers();
  return (list.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

export async function setSessionCookie(name: string, token: string, days: number): Promise<void> {
  (await cookies()).set(name, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: days * 86_400,
  });
}

export async function clearSessionCookie(name: string): Promise<void> {
  (await cookies()).delete(name);
}

export async function sessionToken(name: string): Promise<string | undefined> {
  return (await cookies()).get(name)?.value;
}

export async function currentStaff(): Promise<StaffUser | null> {
  return staffFromToken(db(), await sessionToken(STAFF_COOKIE));
}

/** The signed-in member of staff, who must hold at least this role. */
export async function requireStaff(needed: Role = "employee", options: { beforePasswordChange?: boolean } = {}): Promise<StaffUser> {
  const user = await currentStaff();
  if (!user) throw new ApiError(401, "Please sign in.");
  // A starting passcode only lets its owner choose a password, nothing else.
  if (user.mustChangePassword && !options.beforePasswordChange) {
    throw new ApiError(403, "Please choose your own password first.", { mustChangePassword: true });
  }
  if (!roleAtLeast(user.role, needed)) {
    throw new ApiError(403, needed === "admin" ? "Only an admin can do that." : "Only a manager or admin can do that.");
  }
  return user;
}

export async function currentCustomer(): Promise<CustomerUser | null> {
  return customerFromToken(db(), await sessionToken(CUSTOMER_COOKIE));
}
