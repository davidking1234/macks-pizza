import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";

/** Every test login uses this password (set in reset-db.mjs). */
export const password = "e2e-password-1";

/** A Friday in the season: the practice night the tests run. */
export const FRIDAY = "2027-07-09";
export const TEST_CARD = "practice:4111111111111111";
export const DECLINED_CARD = "practice:4000000000000002";

export const at = (hour: number, minute = 0) => hour * 60 + minute;

/** Calls our own API and returns the answer, failing the test on an error. */
export async function call<T = Record<string, unknown>>(request: APIRequestContext, path: string, body?: unknown): Promise<T> {
  const response = body === undefined ? await request.get(path) : await request.post(path, { data: body });
  const text = await response.text();
  expect(response.ok(), `${path} answered ${response.status()}: ${text}`).toBe(true);
  return JSON.parse(text) as T;
}

/** Calls our own API expecting a refusal; returns the status and message. */
export async function refused(request: APIRequestContext, path: string, body?: unknown): Promise<{ status: number; error: string }> {
  const response = body === undefined ? await request.get(path) : await request.post(path, { data: body });
  expect(response.ok(), `${path} should have been refused`).toBe(false);
  const answer = (await response.json()) as { error?: string };
  return { status: response.status(), error: answer.error ?? "" };
}

/** Answers the choice the practice site offers after signing in: pick one, then Continue. */
export async function welcome(page: Page, choice: RegExp): Promise<void> {
  const box = page.getByRole("dialog", { name: "Welcome" });
  await box.getByRole("radio", { name: choice }).check();
  await box.getByRole("button", { name: "Continue" }).click();
}

/** Signs in on the staff page, as a boss by default. */
export async function signIn(page: Page, username = "david"): Promise<void> {
  await page.goto("/staff");
  await page.getByLabel("Sign-in name").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The practice site offers the tour straight after signing in.
  await welcome(page, /Go straight to the board/);
  await expect(page.locator(".daybar")).toBeVisible();
}

/** A signed-in member of staff with no page open, for setting things up. */
export async function staff(browser: Browser, username = "david"): Promise<BrowserContext> {
  const context = await browser.newContext();
  await call(context.request, "/api/staff/login", { username, password });
  return context;
}

export interface NightOptions {
  scenario?: "busy" | "steady" | "quiet";
  minutes?: number;
  /** Leave the clock running and the pretend customers and kitchen working. */
  live?: boolean;
  speed?: number;
}

/**
 * Starts a practice night on FRIDAY. By default the clock is stopped and
 * nothing happens by itself, so a test sees only what it does.
 */
export async function startNight(request: APIRequestContext, options: NightOptions = {}): Promise<void> {
  const live = options.live ?? false;
  await call(request, "/api/practice", { action: "reset" });
  await call(request, "/api/practice", {
    action: "start",
    scenario: options.scenario ?? "quiet",
    date: FRIDAY,
    minutes: options.minutes ?? at(16, 30),
    speed: options.speed ?? 1,
    autoOrders: live,
    autoKitchen: live,
  });
  if (!live) await call(request, "/api/practice", { action: "clock", running: false });
}

export const plainPie = { type: "pie", quantity: 1, size: "large", base: "red", toppings: [], without: [], options: [], notes: [] };

export interface Placed {
  code: string;
  token: string;
  time: number;
  date: string;
}

/** Places an online pickup order the way the checkout page does. */
export function orderBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    items: [plainPie],
    date: FRIDAY,
    block: at(19, 0),
    name: "Pat Tester",
    phone: "609-555-0142",
    email: "pat@example.com",
    tipCents: 0,
    sourceId: TEST_CARD,
    idempotencyKey: `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    ...overrides,
  };
}
