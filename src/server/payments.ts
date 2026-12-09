/**
 * Taking and refunding card payments.
 *
 * On the practice site with no Square key, payments are pretend: test card
 * 4111 1111 1111 1111 is approved and 4000 0000 0000 0002 is declined. With
 * a Square key, the practice site uses Square's test mode (sandbox) and the
 * live site uses the real thing. The two are never mixed: a practice
 * database refuses a live Square key, and a live database refuses a test one.
 */

import { ApiError } from "./errors";

export type PaymentMode = "practice" | "square-sandbox" | "square" | "off";

export function paymentMode(practice: boolean): PaymentMode {
  const token = process.env.SQUARE_ACCESS_TOKEN;
  const live = process.env.SQUARE_ENVIRONMENT === "production";
  if (!token) return practice ? "practice" : "off";
  if (practice) return live ? "practice" : "square-sandbox";
  return live ? "square" : "off";
}

export interface ChargeLine {
  name: string;
  quantity: number;
  /** Price of the whole line in cents, tax included. */
  amountCents: number;
  note?: string;
}

export interface ChargeRequest {
  /** What the food costs, tax included, without the tip. */
  amountCents: number;
  tipCents: number;
  /** From the card form: a Square card token, or "practice:<card number>". */
  sourceId: string;
  /** The same key always gives the same charge, never two. */
  idempotencyKey: string;
  /** Our order code, shown on the payment in Square. */
  reference: string;
  note: string;
  email?: string;
  lines: ChargeLine[];
}

export interface ChargeResult {
  method: "card" | "practice";
  paymentId: string;
  squareOrderId?: string;
}

export const PRACTICE_CARD_OK = "4111111111111111";
export const PRACTICE_CARD_DECLINED = "4000000000000002";

export async function charge(mode: PaymentMode, request: ChargeRequest): Promise<ChargeResult> {
  if (mode === "off") throw new ApiError(503, "Online payment is not set up yet. Please call us to order.");
  if (request.amountCents <= 0) throw new ApiError(400, "There is nothing to pay for.");

  if (mode === "practice") {
    const number = request.sourceId.replace(/^practice:/, "").replace(/\D/g, "");
    if (!request.sourceId.startsWith("practice:")) throw new ApiError(400, "The card details could not be read.");
    if (number === PRACTICE_CARD_DECLINED) throw new ApiError(402, "The card was declined. Please try another card.");
    if (number !== PRACTICE_CARD_OK) {
      throw new ApiError(402, "On the practice site, use test card 4111 1111 1111 1111. No real card is ever charged here.");
    }
    return { method: "practice", paymentId: `practice-${request.idempotencyKey}` };
  }

  return squareCharge(mode, request);
}

export async function refund(
  mode: PaymentMode,
  input: { paymentId: string; amountCents: number; idempotencyKey: string; reason: string },
): Promise<void> {
  if (input.paymentId.startsWith("practice-")) return;
  if (mode !== "square" && mode !== "square-sandbox") {
    throw new ApiError(503, "Refunds are not available right now. Please refund this order in Square.");
  }
  await square(mode, "POST", "/v2/refunds", {
    idempotency_key: input.idempotencyKey,
    payment_id: input.paymentId,
    amount_money: { amount: input.amountCents, currency: "USD" },
    reason: input.reason.slice(0, 190),
  });
}

// Square

const SQUARE_VERSION = "2025-10-16";
/** New Jersey sales tax, which Mack's prices already include. */
const TAX_PERCENT = "6.625";

function squareBase(mode: PaymentMode): string {
  return mode === "square" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
}

interface SquareError {
  code?: string;
  detail?: string;
  category?: string;
}

export async function square<T = Record<string, unknown>>(
  mode: PaymentMode,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(squareBase(mode) + path, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      "Square-Version": SQUARE_VERSION,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as { errors?: SquareError[] } & T;
  if (!response.ok || data.errors?.length) {
    const first = data.errors?.[0];
    console.error("Square error", path, response.status, JSON.stringify(data.errors ?? {}));
    if (first?.category === "PAYMENT_METHOD_ERROR") throw new ApiError(402, cardMessage(first.code));
    throw new ApiError(502, "We could not reach the payment system. You have not been charged. Please try again.");
  }
  return data;
}

function cardMessage(code: string | undefined): string {
  switch (code) {
    case "CVV_FAILURE":
      return "The security code on the card is not right. Please check it and try again.";
    case "ADDRESS_VERIFICATION_FAILURE":
      return "The ZIP code does not match the card. Please check it and try again.";
    case "INVALID_EXPIRATION":
    case "CARD_EXPIRED":
      return "The card has expired or the date is not right. Please check it and try again.";
    case "INSUFFICIENT_FUNDS":
      return "The card was declined for insufficient funds. Please try another card.";
    default:
      return "The card was declined. Please try another card.";
  }
}

let locationCache: { mode: PaymentMode; id: string } | undefined;

/** The shop's Square location. Test mode has its own, so it is looked up. */
export async function squareLocationId(mode: PaymentMode): Promise<string> {
  if (process.env.SQUARE_LOCATION_ID) return process.env.SQUARE_LOCATION_ID;
  if (locationCache?.mode === mode) return locationCache.id;
  const data = await square<{ locations?: { id: string; status: string }[] }>(mode, "GET", "/v2/locations");
  const location = data.locations?.find((entry) => entry.status === "ACTIVE");
  if (!location) throw new ApiError(503, "Online payment is not set up yet. Please call us to order.");
  locationCache = { mode, id: location.id };
  return location.id;
}

async function squareCharge(mode: PaymentMode, request: ChargeRequest): Promise<ChargeResult> {
  const locationId = await squareLocationId(mode);

  // An itemised order, so the sale shows up in Square's reports like any other.
  const order = await square<{ order: { id: string; total_money: { amount: number } } }>(mode, "POST", "/v2/orders", {
    idempotency_key: `${request.idempotencyKey}-order`,
    order: {
      location_id: locationId,
      reference_id: request.reference,
      source: { name: "Mack's online ordering" },
      line_items: request.lines.map((line) => ({
        name: line.name.slice(0, 500),
        quantity: "1",
        note: line.note?.slice(0, 500),
        base_price_money: { amount: line.amountCents, currency: "USD" },
      })),
      taxes: [{ uid: "nj-sales-tax", name: "New Jersey sales tax", percentage: TAX_PERCENT, type: "INCLUSIVE", scope: "ORDER" }],
    },
  });
  if (order.order.total_money.amount !== request.amountCents) {
    console.error("Square order total differs", order.order.total_money.amount, request.amountCents);
    throw new ApiError(502, "We could not work out the total with the payment system. You have not been charged.");
  }

  const payment = await square<{ payment: { id: string; status: string } }>(mode, "POST", "/v2/payments", {
    idempotency_key: request.idempotencyKey,
    source_id: request.sourceId,
    amount_money: { amount: request.amountCents, currency: "USD" },
    tip_money: request.tipCents > 0 ? { amount: request.tipCents, currency: "USD" } : undefined,
    order_id: order.order.id,
    location_id: locationId,
    reference_id: request.reference,
    note: request.note.slice(0, 500),
    buyer_email_address: request.email,
    autocomplete: true,
  });
  if (payment.payment.status !== "COMPLETED" && payment.payment.status !== "APPROVED") {
    throw new ApiError(402, "The card was declined. Please try another card.");
  }
  return { method: "card", paymentId: payment.payment.id, squareOrderId: order.order.id };
}

/** What the card form in the browser needs. Nothing here is secret. */
export interface PaymentConfig {
  mode: PaymentMode;
  /** Square's public application and location ids, when Square is in use. */
  applicationId?: string;
  locationId?: string;
}

export async function paymentConfig(practice: boolean): Promise<PaymentConfig> {
  const mode = paymentMode(practice);
  if (mode !== "square" && mode !== "square-sandbox") return { mode };
  const applicationId = process.env.SQUARE_APPLICATION_ID;
  if (!applicationId) return { mode: practice ? "practice" : "off" };
  try {
    return { mode, applicationId, locationId: await squareLocationId(mode) };
  } catch {
    return { mode: practice ? "practice" : "off" };
  }
}
