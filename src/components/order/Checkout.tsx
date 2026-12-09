"use client";

/**
 * The last step: the order, when to collect it, who it is for, a tip and the
 * card. Used for online pickup orders and for orders from a phone inside the
 * restaurant, which have no time to choose and may be paid for later.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiProblem, problemMessage } from "@/lib/api";
import { cartItems, cartPies, cartTotal, newOrderKey, tipAmount, type CartLine, type TipChoice } from "@/lib/cart";
import type { PickupTimes, PlacedOrder } from "@/lib/customer-api";
import { formatClock, formatDay } from "@/lib/time";
import { tableName } from "@/lib/tables";
import { tableKey } from "./table-key";
import { site } from "@/data/site";
import CardForm, { canPayByCard, type CardHandle } from "./CardForm";
import CartLines, { cartProblem } from "./CartLines";
import type { OrderWhere, Shop } from "./OrderApp";
import PickupPicker, { chosenDay } from "./PickupPicker";
import TipPicker from "./TipPicker";
import { Button, Field, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle } from "./ui";

export interface CheckoutForm {
  name: string;
  phone: string;
  email: string;
  date?: string;
  block?: number;
  tip: TipChoice;
}

interface Props {
  where: OrderWhere;
  shop: Shop;
  lines: CartLine[];
  form: CheckoutForm;
  onForm: (form: CheckoutForm) => void;
  onLines: (lines: CartLine[]) => void;
  onEdit: (line: CartLine) => void;
  onBack: () => void;
  /** The order went through. */
  onPlaced: (placed: PlacedOrder) => void;
  /** The server says this order was already placed (a retry after a dropped connection). */
  onAlreadyPlaced: (code: string) => void;
}

const emailLooksRight = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
const phoneDigits = (phone: string) => phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export default function Checkout({ where, shop, lines, form, onForm, onLines, onEdit, onBack, onPlaced, onAlreadyPlaced }: Props) {
  const pickup = where.kind === "pickup";
  const mode = pickup ? "pickup" : "inPerson";
  const payNow = shop.payOnPhone;
  const pies = cartPies(lines);
  const subtotal = cartTotal(lines);
  const tip = payNow ? tipAmount(form.tip, subtotal) : { cents: 0 };
  const total = subtotal + tip.cents;

  const [times, setTimes] = useState<PickupTimes | null>(null);
  const [timesProblem, setTimesProblem] = useState("");
  const [timesRound, setTimesRound] = useState(0);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [problem, setProblem] = useState("");
  const card = useRef<CardHandle>(null);
  /** The key for this attempt, kept for a retry of exactly the same order. */
  const attempt = useRef<{ key: string; order: string } | null>(null);

  // Next.js keeps this page, hidden, after the customer moves on to the
  // confirmation. Forget the finished order so coming back starts afresh.
  useLayoutEffect(() => {
    return () => {
      setPlaced(false);
      setTried(false);
      setProblem("");
    };
  }, []);

  // Ask which times have room whenever the number of pies changes.
  useEffect(() => {
    if (!pickup) return;
    let current = true;
    api<PickupTimes>(`/api/order/times?pies=${Math.max(pies, 1)}`)
      .then((data) => {
        if (!current) return;
        setTimes(data);
        setTimesProblem("");
      })
      .catch((error) => {
        if (current) setTimesProblem(problemMessage(error));
      });
    return () => {
      current = false;
    };
  }, [pickup, pies, timesRound]);

  const day = times ? chosenDay(times, form.date) : undefined;
  // A time only counts for the day it was chosen on: if that day fills up and
  // another is shown instead, the customer chooses again.
  const block = day && form.date === day.date && form.block !== undefined && day.blocks.includes(form.block) ? form.block : undefined;

  const itemsProblem = cartProblem(lines, mode, shop.soldOut, shop.maxPies);
  const problems = {
    name: form.name.trim() === "" ? "Please enter a name for the order." : undefined,
    phone: pickup && phoneDigits(form.phone).length !== 10 ? "Please enter a 10 digit phone number." : undefined,
    email:
      (pickup || (payNow && form.email.trim() !== "")) && !emailLooksRight(form.email) ? "Please enter a valid email address." : undefined,
    time: pickup && (!day || block === undefined) ? "Please choose a pickup time." : undefined,
  };
  const firstProblem = itemsProblem ?? problems.time ?? problems.name ?? problems.phone ?? problems.email ?? tip.problem;

  /** Something to fix on the page comes first; otherwise what the server or the card form last said. */
  const shownProblem = (tried ? firstProblem : undefined) ?? problem;

  async function place() {
    setTried(true);
    if (sending || placed) return;
    setProblem("");
    if (firstProblem) return;
    setSending(true);
    try {
      let sourceId: string | undefined;
      if (payNow) {
        const source = (await card.current?.getSource()) ?? { problem: "The card form is not ready yet. Please try again." };
        if (source.problem !== undefined) {
          setProblem(source.problem);
          return;
        }
        sourceId = source.sourceId;
      }

      const items = cartItems(lines);
      const details = pickup
        ? { items, date: day!.date, block, name: form.name, phone: form.phone, email: form.email, tipCents: tip.cents }
        : {
            mode: where.kind,
            table: where.kind === "dineIn" ? where.table : undefined,
            tableKey: tableKey(where.kind === "dineIn" ? where.table : "counter"),
            items,
            name: form.name,
            email: (payNow && form.email.trim()) || undefined,
            tipCents: tip.cents,
            pay: payNow ? "card" : "later",
          };
      // One key per attempt. The same order sent again after a dropped
      // connection keeps its key, so it can never be placed or charged twice.
      const order = JSON.stringify(details);
      if (attempt.current?.order !== order) attempt.current = { key: newOrderKey(), order };

      const result = await api<PlacedOrder>(pickup ? "/api/order" : "/api/table/order", {
        ...details,
        sourceId,
        idempotencyKey: attempt.current.key,
      });
      setPlaced(true);
      onPlaced(result);
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 409 && typeof error.data.code === "string") {
        setPlaced(true);
        onAlreadyPlaced(error.data.code);
        return;
      }
      // A dropped connection or a fault on our side may have reached the
      // kitchen, so the key is kept. Anything else was refused: start afresh.
      // "wait" means the same order is being placed by an earlier press right now.
      const unsure = error instanceof ApiProblem && (error.status === 0 || error.status >= 500 || error.data.wait === true);
      if (!unsure) attempt.current = null;
      if (error instanceof ApiProblem && error.data.refreshTimes) {
        // The time filled up: fetch the times again, and keep the reason on screen while they choose another.
        setTimesRound((round) => round + 1);
        setTried(false);
      }
      setProblem(problemMessage(error));
    } finally {
      setSending(false);
    }
  }

  if (placed) {
    return (
      <OrderPage narrow>
        <p className="flex min-h-[50vh] items-center justify-center text-center text-xl italic" role="status">
          Your order is in. Taking you to your confirmation…
        </p>
      </OrderPage>
    );
  }

  if (lines.length === 0) {
    return (
      <OrderPage narrow>
        <PageTitle>Your order</PageTitle>
        <p className="mt-4">Your order is empty.</p>
        <Button className="mt-6" onClick={onBack}>
          See the menu
        </Button>
      </OrderPage>
    );
  }

  const cannotPay = payNow && !canPayByCard(shop.payment);

  return (
    <OrderPage narrow>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void place();
        }}
      >
        <Button look="quiet" className="-ml-3 px-3" onClick={onBack}>
          <span aria-hidden>&larr;</span> Back to the menu
        </Button>
        <PageTitle>Checkout</PageTitle>
        {where.kind === "dineIn" && <p className="mt-2 text-xl">Ordering for {tableName(where.table)}. Your order goes straight to the kitchen.</p>}
        {where.kind === "walkIn" && <p className="mt-2 text-xl">Ordering at the counter, to take away.</p>}

        <div className="mt-6 space-y-5">
          <Panel>
            <PanelTitle>Your order</PanelTitle>
            <div className="mt-3">
              <CartLines lines={lines} mode={mode} soldOut={shop.soldOut} maxPies={shop.maxPies} onChange={onLines} onEdit={onEdit} />
            </div>
            <Button look="secondary" className="mt-3 min-h-11 text-base" onClick={onBack}>
              Add something else
            </Button>
          </Panel>

          {pickup && (
            <Panel>
              <PanelTitle>Pickup time</PanelTitle>
              <div className="mt-3">
                {timesProblem && !times ? (
                  <Notice tone="problem">
                    {timesProblem}{" "}
                    <button type="button" className="cursor-pointer underline" onClick={() => setTimesRound((round) => round + 1)}>
                      Try again
                    </button>
                  </Notice>
                ) : !times ? (
                  <p className="min-h-40 italic text-charcoal/70">Finding the times with room…</p>
                ) : (
                  <PickupPicker times={times} date={form.date} block={block} onChange={(date, next) => onForm({ ...form, date, block: next })} />
                )}
                {tried && times && problems.time && day && <p className="mt-2 text-base text-danger">{problems.time}</p>}
              </div>
            </Panel>
          )}

          <Panel>
            <PanelTitle>Your details</PanelTitle>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field
                className="sm:col-span-2"
                label="Name for the order"
                autoComplete="name"
                maxLength={60}
                value={form.name}
                onChange={(name) => onForm({ ...form, name })}
                problem={tried ? problems.name : undefined}
              />
              {pickup && (
                <Field
                  label="Phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(phone) => onForm({ ...form, phone })}
                  hint="In case we need to reach you about your order."
                  problem={tried ? problems.phone : undefined}
                />
              )}
              {(pickup || payNow) && (
                <Field
                  className={pickup ? "" : "sm:col-span-2"}
                  label={pickup ? "Email" : "Email (optional)"}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(email) => onForm({ ...form, email })}
                  hint={pickup ? "We send your confirmation here." : "For a copy of your confirmation."}
                  problem={tried ? problems.email : undefined}
                />
              )}
            </div>
          </Panel>

          {payNow && (
            <Panel>
              <TipPicker percents={shop.tipPercents} subtotal={subtotal} choice={form.tip} onChange={(choice) => onForm({ ...form, tip: choice })} />
            </Panel>
          )}

          <Panel>
            <PanelTitle>Payment</PanelTitle>
            <div className="mt-3">
              {payNow ? (
                <CardForm ref={card} payment={shop.payment} />
              ) : (
                <Notice>Nothing is charged now. You pay your server at the table when you are ready.</Notice>
              )}
            </div>
          </Panel>

          <Panel>
            <dl className="space-y-1">
              <div className="flex items-baseline justify-between gap-4">
                <dt>Food and drinks</dt>
                <dd>
                  <Money cents={subtotal} />
                </dd>
              </div>
              {payNow && (
                <div className="flex items-baseline justify-between gap-4">
                  <dt>Tip</dt>
                  <dd>
                    <Money cents={tip.cents} />
                  </dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-4 border-t border-navy/20 pt-2 text-2xl font-bold text-navy">
                <dt className="font-heading">Total</dt>
                <dd>
                  <Money cents={total} />
                </dd>
              </div>
            </dl>
            <p className="mt-1 text-base text-charcoal/75">Prices include sales tax.</p>
            {pickup && day && block !== undefined && (
              <p className="mt-3">
                Pickup {formatDay(day.date)}, around {formatClock(block)}, at {site.address.street}.
              </p>
            )}
            {shownProblem && (
              <Notice tone="problem" className="mt-4">
                {shownProblem}
              </Notice>
            )}
            <Button type="submit" className="mt-4 w-full text-xl" disabled={sending || cannotPay} aria-busy={sending}>
              {sending ? (
                "Sending your order…"
              ) : payNow ? (
                <>
                  Place order and pay <Money cents={total} />
                </>
              ) : (
                "Send to the kitchen"
              )}
            </Button>
          </Panel>
        </div>
      </form>
    </OrderPage>
  );
}
