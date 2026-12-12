"use client";

/**
 * The last step: the order, when to collect it, who it is for, a tip and the
 * card. Used for online pickup orders and for orders from a phone inside the
 * restaurant, which have no time to choose and may be paid for later.
 */

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { api, ApiProblem, problemMessage } from "@/lib/api";
import { cartItems, cartPies, cartTotal, newOrderKey, tipAmount, type CartLine, type TipChoice } from "@/lib/cart";
import type { PlacedOrder } from "@/lib/customer-api";
import { formatDay } from "@/lib/time";
import { tableName } from "@/lib/tables";
import { tableKey } from "./table-key";
import { site } from "@/data/site";
import CardForm, { canPayByCard, type CardHandle } from "./CardForm";
import CartLines, { cartProblem } from "./CartLines";
import type { OrderWhere, Shop } from "./OrderApp";
import { pickupWindowLabel, usePickupTimes } from "./PickupEstimate";
import { checkoutKey, rememberCheckout, withCheckout } from "./cart-store";
import type { recoverCheckout } from "@/server/orders";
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
}

const emailLooksRight = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
const phoneDigits = (phone: string) => phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export default function Checkout({ where, shop, lines, form, onForm, onLines, onEdit, onBack, onPlaced }: Props) {
  const pickup = where.kind === "pickup";
  const mode = pickup ? "pickup" : "inPerson";
  const payNow = shop.payOnPhone;
  const pies = cartPies(lines);
  const subtotal = cartTotal(lines);
  const tip = payNow ? tipAmount(form.tip, subtotal) : { cents: 0 };
  const total = subtotal + tip.cents;

  const [timesRound, setTimesRound] = useState(0);
  const picker = useRef<HTMLDivElement>(null);
  const [uncertain, setUncertain] = useState(false);
  const [checkRound, setCheckRound] = useState(0);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [timeNotice, setTimeNotice] = useState("");
  const [placed, setPlaced] = useState(false);
  const [problem, setProblem] = useState("");
  const card = useRef<CardHandle>(null);
  const checkout = useRef<HTMLFormElement>(null);

  // Next.js keeps this page, hidden, after the customer moves on to the
  // confirmation. Forget the finished order so coming back starts afresh.
  useLayoutEffect(() => {
    return () => {
      setPlaced(false);
      setTried(false);
      setProblem("");
    };
  }, []);

  function confirm(result: PlacedOrder) {
    if (!result?.code || !result.token) throw new Error("We couldn’t confirm your order.");
    setPlaced(true);
    onPlaced(result);
    rememberCheckout(where.kind, null);
  }

  const showReceipt = useEffectEvent(confirm);
  useEffect(() => {
    const key = checkoutKey(where.kind);
    let active = true;
    if (key) {
      api<Awaited<ReturnType<typeof recoverCheckout>>>("/api/order/recover", { idempotencyKey: key }, undefined, AbortSignal.timeout(12_000))
        .then((result) => {
          if (!active || checkoutKey(where.kind) !== key) return;
          if (result.state === "placed") showReceipt(result.order);
          else {
            setUncertain(result.state !== "missing");
            setProblem(result.state === "missing" ? "No order found yet. You can try again with this cart." : "");
          }
        })
        .catch(() => {
          if (active) setUncertain(true);
        });
    }
    return () => {
      active = false;
    };
  }, [where.kind, checkRound]);

  const available = usePickupTimes(pickup ? pies : null, timesRound, (updated) => {
    // Only the customer can replace a chosen window. If it reopens later, they still choose it explicitly.
    if (form.block === undefined || sending || uncertain) return;
    if (updated.days.find((day) => day.date === form.date)?.blocks.includes(form.block)) return;
    onForm({ ...form, block: undefined });
    setTimeNotice("That pickup time is no longer available. Please choose another time.");
  });
  const times = available?.times;
  const timesProblem = available?.problem;
  // An unresolved payment may be holding the final spot in the selected
  // window. Preserve that original request so the server can look it up.
  const recovering = uncertain && form.date !== undefined && form.block !== undefined;
  const day = recovering ? { date: form.date!, blocks: [form.block!] } : times ? chosenDay(times, form.date) : undefined;
  // A time only counts for the day it was chosen on: if that day fills up and
  // another is shown instead, the customer chooses again.
  const block = day && form.date === day.date && form.block !== undefined && day.blocks.includes(form.block) ? form.block : undefined;

  const itemsProblem = cartProblem(lines, mode, shop.soldOut, shop.maxPies);
  const problems = {
    name: form.name.trim() === "" ? "Please enter a name for the order." : undefined,
    phone: pickup && phoneDigits(form.phone).length !== 10 ? "Please enter a 10-digit phone number." : undefined,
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
    if (firstProblem) {
      if (firstProblem === problems.time) picker.current?.scrollIntoView({ block: "center" });
      else requestAnimationFrame(() => checkout.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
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
      await withCheckout(where.kind, lines, async () => {
        const previous = checkoutKey(where.kind);
        const key = previous ?? newOrderKey();
        rememberCheckout(where.kind, key);
        try {
          const result = await api<PlacedOrder>(pickup ? "/api/order" : "/api/table/order", {
            ...details,
            expectedTotalCents: total,
            sourceId,
            idempotencyKey: key,
          }, undefined, AbortSignal.timeout(90_000));
          confirm(result);
        } catch (error) {
          // A request can reach the kitchen even when its response is lost.
          // A validation error on a retry says nothing about the earlier attempt.
          const refused = error instanceof ApiProblem && [400, 402, 403, 409, 429].includes(error.status) && !error.data.wait;
          if (refused && (!previous || error.status === 402)) {
            rememberCheckout(where.kind, null);
            setUncertain(false);
          } else setUncertain(true);
          throw error;
        }
      });
    } catch (error) {
      if (error instanceof ApiProblem && error.data.refreshTimes) {
        // The time filled up: fetch the times again, and keep the reason on screen while they choose another.
        onForm({ ...form, block: undefined });
        setTimeNotice(problemMessage(error));
        setTimesRound((round) => round + 1);
        picker.current?.scrollIntoView({ block: "center" });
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
        ref={checkout}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void place();
        }}
      >
        <Button look="quiet" className="-ml-3 px-3" disabled={sending} onClick={onBack}>
          <span aria-hidden>&larr;</span> Back to the menu
        </Button>
        <PageTitle>Checkout</PageTitle>
        {where.kind === "dineIn" && <p className="mt-2 text-xl">Ordering for {tableName(where.table)}. Your order goes straight to the kitchen.</p>}
        {where.kind === "walkIn" && <p className="mt-2 text-xl">Ordering at the counter, for takeout.</p>}

        <fieldset className="mt-6 min-w-0 space-y-5" disabled={sending}>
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
              <div ref={picker} className="mt-3">
                {timeNotice && <Notice tone="warning" className="mb-3">{timeNotice}</Notice>}
                {recovering ? (
                  <Notice>Checking the original pickup window. Confirm this order before choosing a different time.</Notice>
                ) : timesProblem && !times ? (
                  <Notice tone="problem">
                    {timesProblem}{" "}
                    <button type="button" className="cursor-pointer underline" onClick={() => setTimesRound((round) => round + 1)}>
                      Try again
                    </button>
                  </Notice>
                ) : !times ? (
                  <p className="min-h-40 italic text-charcoal/70">Finding the times with room…</p>
                ) : (
                  <PickupPicker
                    times={times}
                    date={form.date}
                    block={block}
                    onChange={(date, next) => {
                      onForm({ ...form, date, block: next });
                      setProblem("");
                      setTimeNotice("");
                    }}
                  />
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
              <div className="mt-3 rounded-md bg-sand px-3 py-2 text-navy">
                <p className="font-bold">Pickup · {pickupWindowLabel(block, day)}</p>
                <p className="text-base">{formatDay(day.date)} · {site.address.street}</p>
              </div>
            )}
            {shownProblem && (
              <Notice tone="problem" className="mt-4">
                {shownProblem}
              </Notice>
            )}
            {uncertain && (
              <Notice tone="warning" className="mt-4">
                <p>We haven’t confirmed your last order. Check its status before ordering again, or call <a href={site.phone.href} className="underline">{site.phone.display}</a>.</p>
                <Button className="mt-2" look="secondary" onClick={() => setCheckRound((round) => round + 1)}>Check order status</Button>
              </Notice>
            )}
            <Button type="submit" className="mt-4 w-full flex-wrap gap-y-0 max-sm:px-3 sm:text-xl" disabled={sending || cannotPay} aria-busy={sending}>
              {sending ? (
                "Sending your order…"
              ) : uncertain ? (
                payNow ? <>Retry payment · <Money cents={total} /></> : "Retry this order"
              ) : payNow ? (
                <>
                  Place order and pay <Money cents={total} />
                </>
              ) : (
                "Send to the kitchen"
              )}
            </Button>
          </Panel>
        </fieldset>
      </form>
    </OrderPage>
  );
}
