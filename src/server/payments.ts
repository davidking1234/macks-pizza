/**
 * Taking and refunding card payments.
 *
 * On the practice site with no Square key, payments are pretend: test card
 * 4111 1111 1111 1111 is approved and 4000 0000 0000 0002 is declined. With
 * a Square key, the practice site uses Square's test mode (sandbox) and the
 * live site uses the real thing. The two are never mixed: a practice
 * database refuses a live Square key, and a live database refuses a test one.
 */

import { createHash } from "node:crypto";
import { ApiError } from "./errors";

export type PaymentMode = "practice" | "square-sandbox" | "square" | "off";

export function paymentMode(practice: boolean): PaymentMode {
  const token = process.env.SQUARE_ACCESS_TOKEN;
  const live = process.env.SQUARE_ENVIRONMENT === "production";
  // A site set up for real money never takes the pretend card, whatever its database says.
  if (practice) return live ? "off" : token ? "square-sandbox" : "practice";
  return live && token ? "square" : "off";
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
  /**
   * When an earlier try at this charge was started. Before charging again
   * we ask the card company whether that one went through after all.
   */
  earlierTryAt?: Date;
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

/**
 * The card company gave no clear answer, so the card may or may not have
 * been charged. The order is kept on hold; trying again with the same
 * details finishes it without charging twice.
 */
export class PaymentUnknown extends ApiError {
  constructor() {
    super(502, "We could not confirm the payment with the card company. Please press Pay again. You will not be charged twice.", {
      retry: true,
    });
  }
}

/** Square could not be reached, or had a problem of its own. */
export class SquareUnreachable extends ApiError {
  constructor() {
    super(502, "We could not reach the payment system. Please try again in a moment.");
  }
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
  // A refund sent twice with the same key is only paid once.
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
  let response: Response;
  try {
    response = await fetch(squareBase(mode) + path, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "Square-Version": SQUARE_VERSION,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    console.error("Square did not answer", path, error);
    throw new SquareUnreachable();
  }
  const data = (await response.json().catch(() => ({}))) as { errors?: SquareError[] } & T;
  if (!response.ok || data.errors?.length) {
    const first = data.errors?.[0];
    console.error("Square error", path, response.status, JSON.stringify(data.errors ?? {}));
    if (response.status >= 500 || response.status === 429) throw new SquareUnreachable();
    if (first?.category === "PAYMENT_METHOD_ERROR") throw new ApiError(402, cardMessage(first.code));
    throw new ApiError(502, "The payment system could not do that. Please try again.", { squareCode: first?.code });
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

/** A short key Square accepts (45 characters at most), made from what must not be charged twice. */
function squareKey(...parts: (string | number)[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 40);
}

interface SquarePayment {
  id: string;
  status: string;
  reference_id?: string;
  order_id?: string;
}

/**
 * Looks for a payment that went through for one of our orders, by the order
 * code we send as the reference. Used when an earlier answer was lost.
 */
export async function findPayment(mode: PaymentMode, reference: string, since: Date): Promise<ChargeResult | undefined> {
  if (mode !== "square" && mode !== "square-sandbox") return undefined;
  const locationId = await squareLocationId(mode);
  const begin = new Date(since.getTime() - 60_000).toISOString();
  let cursor: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const query = new URLSearchParams({ begin_time: begin, location_id: locationId, limit: "100", sort_order: "ASC" });
    if (cursor) query.set("cursor", cursor);
    const data = await square<{ payments?: SquarePayment[]; cursor?: string }>(mode, "GET", `/v2/payments?${query}`);
    const match = data.payments?.find((payment) => payment.reference_id === reference && ["COMPLETED", "APPROVED"].includes(payment.status));
    if (match) return { method: "card", paymentId: match.id, squareOrderId: match.order_id };
    if (!data.cursor) break;
    cursor = data.cursor;
  }
  return undefined;
}

/**
 * Closes the unpaid order left in Square when a card is refused, so Square's
 * records hold only orders that were paid. Never throws: what the customer
 * is told about their card matters more than the tidying.
 */
async function cancelSquareOrder(mode: PaymentMode, locationId: string, order: { id: string; version: number }): Promise<boolean> {
  const cancel = (version: number) =>
    square(mode, "PUT", `/v2/orders/${order.id}`, {
      idempotency_key: squareKey("cancel", order.id, version),
      order: { location_id: locationId, version, state: "CANCELED" },
    });
  try {
    await cancel(order.version);
    return true;
  } catch {
    // The order may have moved on a version since it was made: read it and try once more.
    try {
      const current = await square<{ order: { version: number; state: string } }>(mode, "GET", `/v2/orders/${order.id}`);
      if (current.order.state === "CANCELED") return true;
      await cancel(current.order.version);
      return true;
    } catch {
      return false;
    }
  }
}

async function squareCharge(mode: PaymentMode, request: ChargeRequest): Promise<ChargeResult> {
  const locationId = await squareLocationId(mode);

  // An earlier try may have gone through without us hearing. If so, that is the payment.
  if (request.earlierTryAt) {
    const earlier = await findPayment(mode, request.reference, request.earlierTryAt);
    if (earlier) return earlier;
  }

  // An itemised order, so the sale shows up in Square's reports like any other.
  // Nothing is charged by this step.
  const lines = request.lines.map((line) => ({
    name: line.name.slice(0, 500),
    quantity: "1",
    note: line.note?.slice(0, 500),
    base_price_money: { amount: line.amountCents, currency: "USD" },
  }));
  // Each try with new card details gets its own order, because a refused try's order is cancelled.
  const order = await square<{ order: { id: string; version: number; total_money: { amount: number } } }>(mode, "POST", "/v2/orders", {
    idempotency_key: squareKey("order", request.idempotencyKey, request.reference, JSON.stringify(lines), request.sourceId),
    order: {
      location_id: locationId,
      reference_id: request.reference,
      source: { name: "Mack's online ordering" },
      line_items: lines,
      taxes: [{ uid: "nj-sales-tax", name: "New Jersey sales tax", percentage: TAX_PERCENT, type: "INCLUSIVE", scope: "ORDER" }],
    },
  });
  if (order.order.total_money.amount !== request.amountCents) {
    console.error("Square order total differs", order.order.total_money.amount, request.amountCents);
    await cancelSquareOrder(mode, locationId, order.order);
    throw new ApiError(502, "We could not work out the total with the payment system. You have not been charged.");
  }

  let payment: { payment: SquarePayment };
  try {
    payment = await square<{ payment: SquarePayment }>(mode, "POST", "/v2/payments", {
      // The same order paid with the same card details is one charge, however often it is sent.
      idempotency_key: squareKey("payment", request.idempotencyKey, request.reference, request.sourceId),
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
  } catch (error) {
    // No answer, or a broken one: the card may have been charged all the same.
    if (error instanceof SquareUnreachable) throw new PaymentUnknown();
    // A clear refusal: nothing was charged, so the order made for it is closed.
    const squareOrderCancelled = await cancelSquareOrder(mode, locationId, order.order);
    if (error instanceof ApiError && error.status !== 402) {
      throw new ApiError(502, "We could not take the payment. You have not been charged. Please check the card details and try again.", {
        squareOrderCancelled,
      });
    }
    if (error instanceof ApiError) throw new ApiError(error.status, error.message, { ...error.extra, squareOrderCancelled });
    throw error;
  }
  if (payment.payment.status !== "COMPLETED" && payment.payment.status !== "APPROVED") {
    const failed = payment.payment.status === "FAILED" || payment.payment.status === "CANCELED";
    const squareOrderCancelled = failed ? await cancelSquareOrder(mode, locationId, order.order) : false;
    throw new ApiError(402, "The card was declined. Please try another card.", { squareOrderCancelled });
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
