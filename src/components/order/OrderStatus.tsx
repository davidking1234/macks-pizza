"use client";

/**
 * The confirmation and "manage my order" page, `/order/<code>`. It shows the
 * pickup number, what was ordered and how the order is getting on, and lets
 * the customer cancel while that is still allowed. Orders placed from a
 * table or the counter use the same page with their own wording.
 */

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { site } from "@/data/site";
import { api, ApiProblem, problemMessage } from "@/lib/api";
import type { CustomerOrder } from "@/lib/customer-api";
import { detailsLine, groupSame } from "@/lib/cart";
import { itemTitle } from "@/lib/describe";
import { hasGlutenFree } from "@/lib/order-check";
import { orderProgress } from "@/lib/order-status";
import { pickupNumber } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { tableName } from "@/lib/tables";
import { formatClock, formatDay } from "@/lib/time";
import GlutenFreeNotice from "./GlutenFreeNotice";
import { Button, Eyebrow, linkClass, LinkButton, Loading, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle } from "./ui";

const REFRESH_MS = 20_000;

function Steps({ step, order }: { step: number; order: CustomerOrder }) {
  const mixed = order.items.some(line => line.item.type !== "pie");
  const names = ["Order received", order.progress.pies ? "In the oven" : "Preparing",
    order.status === "done" ? "Handed over" : mixed ? "Handoff" : "Ready"];
  return (
    <ol className="mt-3 grid grid-cols-3 gap-2 text-center text-base leading-tight">
      {names.map((name, index) => (
        <li key={name} aria-current={index === step ? "step" : undefined}>
          <span aria-hidden className={`block h-2 rounded-full ${index <= step ? "bg-navy" : "bg-navy/15"}`} />
          <span className={`mt-1 block ${index === step ? "font-bold text-navy" : "text-charcoal/70"}`}>{name}</span>
        </li>
      ))}
    </ol>
  );
}

function subscribeToFragment(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

export default function OrderStatus() {
  // Next.js keeps this page, hidden, while the customer looks at another, and
  // the address is then the other page's: there may be no code for a while.
  const code = useParams<{ code?: string }>().code ?? "";
  const search = useSearchParams();
  // Keep guest access out of request URLs. Still accept links emailed before the change.
  const hash = useSyncExternalStore(subscribeToFragment, () => window.location.hash, () => null);
  if (hash === null || !code) return <Loading>Finding your order…</Loading>;
  const key = new URLSearchParams(hash.slice(1)).get("k") ?? search.get("k") ?? "";

  // A response for an earlier link must never be shown as this order.
  return <OrderReceipt key={`${code}:${key}`} code={code} token={key} />;
}

function OrderReceipt({ code, token: key }: { code: string; token: string }) {
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelProblem, setCancelProblem] = useState("");

  // A private #k fragment isn't an anchor. Open at the receipt, never at
  // checkout's old scroll offset. Later progress polls leave reading position alone.
  const loaded = !!order;
  useLayoutEffect(() => {
    if (loaded) window.scrollTo({ top: 0, behavior: "instant" });
  }, [loaded]);

  // Prevent a slower poll from overwriting a newer status or a cancellation.
  const request = useRef(0);
  const address = `/api/order/${encodeURIComponent(code)}`;
  const refresh = useCallback(() => {
    const round = ++request.current;
    api<{ order: CustomerOrder }>(address, undefined, key ? { "X-Order-Key": key } : undefined, AbortSignal.timeout(12_000))
      .then((data) => {
        if (round !== request.current) return;
        if (!data.order) throw new Error("We couldn’t load your order.");
        setOrder(data.order);
        setProblem("");
      })
      .catch((error) => {
        if (round !== request.current) return;
        if (error instanceof ApiProblem && [401, 403, 404].includes(error.status)) setOrder(null);
        setProblem(problemMessage(error));
      });
  }, [address, key]);

  // Keep the progress line fresh while the page is open and in view.
  useEffect(() => {
    refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  async function cancel() {
    setCancelling(true);
    setCancelProblem("");
    try {
      const data = await api<{ order: CustomerOrder }>(`/api/order/${encodeURIComponent(code)}`, { action: "cancel", k: key || undefined });
      if (!data.order) throw new Error("We couldn’t confirm the cancellation.");
      ++request.current;
      setOrder(data.order);
      setProblem("");
      setConfirming(false);
    } catch (error) {
      setCancelProblem(problemMessage(error));
      refresh();
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    if (!problem) return <Loading>Finding your order…</Loading>;
    return (
      <OrderPage narrow>
        <PageTitle>Check your order</PageTitle>
        <Notice tone="problem" className="mt-6">
          We couldn’t confirm your order here. Check your email or call us before ordering again.
        </Notice>
        <p className="mt-4">
          If you have an account, <Link href="/account" className={linkClass}>sign in</Link> to see your orders.
          You can also call <a href={site.phone.href} className={`${linkClass} whitespace-nowrap`}>{site.phone.display}</a>.
        </p>
        <Button className="mt-4" onClick={refresh}>
          Try again
        </Button>
      </OrderPage>
    );
  }

  const cancelled = order.status === "cancelled";
  const pickup = order.kind === "pickup";
  const progress = orderProgress(order);
  const items = order.items.map((entry) => entry.item);
  const paidByCard = order.paid && !cancelled;

  return (
    <OrderPage narrow>
      <PageTitle>{cancelled ? "Order canceled" : pickup ? "Thank you! Your order is in." : "Thank you! The kitchen has your order."}</PageTitle>

      {problem && <Notice tone="warning" className="mt-4">We can’t update this order right now. Showing its last known status.</Notice>}
      {cancelled && (
        <Notice tone="good" className="mt-6 text-lg">
          This order has been canceled.{" "}
          {order.refunded > 0
            ? `${formatMoney(order.refunded)} has been refunded to your card. It can take a few days to show on your statement.`
            : order.paid
              ? "If you were charged, please call us about your refund."
              : "Nothing was charged."}
        </Notice>
      )}

      <Panel className="mt-6 text-center">
        {pickup ? (
          <>
            <Eyebrow>Your pickup number</Eyebrow>
            <p className={`font-heading text-7xl font-bold tabular-nums leading-none sm:text-8xl ${cancelled ? "text-charcoal/40 line-through" : "text-navy"} mt-3`}>
              {pickupNumber(order.time)}
            </p>
            <p className="mt-3 text-xl text-balance">
              {!cancelled && "Ready at "}<strong className="whitespace-nowrap">{formatClock(order.time)}</strong> · {formatDay(order.date)}
            </p>
            {!cancelled && <p className="mt-3 text-xl font-bold">Give your number and name at pickup.</p>}
          </>
        ) : order.kind === "dineIn" ? (
          <>
            <Eyebrow>Your table</Eyebrow>
            <p className="mt-3 font-heading text-4xl font-bold text-balance text-navy sm:text-6xl">{tableName(order.table)}</p>
          </>
        ) : (
          <>
            <Eyebrow>Order for</Eyebrow>
            <p className="mt-3 font-heading text-4xl font-bold leading-tight text-balance text-navy sm:text-5xl">{order.name}</p>
          </>
        )}
        {!pickup && !cancelled && (
          <p className="mt-3 text-xl text-pretty">
            {order.kind === "dineIn" ? "We will bring your order to you." : "Pick up at the counter."} It should be ready around{" "}
            <span className="whitespace-nowrap">{formatClock(order.time)}</span>.
          </p>
        )}
        <p className="mt-3 text-base text-charcoal/75">
          Order {order.code}
          {pickup && order.name ? ` for ${order.name}` : ""}
        </p>
      </Panel>

      {!cancelled && (
        <Panel className="mt-5">
          <PanelTitle>Order progress</PanelTitle>
          <Steps step={progress.step} order={order} />
          <p className="mt-3" role="status">
            {progress.line}
          </p>
        </Panel>
      )}

      <Panel className="mt-5">
        <PanelTitle>Your order</PanelTitle>
        <ul className="mt-3 divide-y divide-navy/10">
          {groupSame(order.items).map((entry, index) => {
            const details = detailsLine(entry.item);
            return (
              <li key={index} className="flex items-baseline justify-between gap-4 py-2 first:pt-0">
                <div>
                  <p className="font-bold leading-tight">
                    {entry.item.quantity > 1 && <span className="font-heading tabular-nums">{entry.item.quantity} &times; </span>}
                    {itemTitle(entry.item)}
                  </p>
                  {details && <p className="mt-1 text-base leading-snug text-charcoal/80 [overflow-wrap:anywhere]">{details}</p>}
                </div>
                <Money cents={entry.price} />
              </li>
            );
          })}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-navy/20 pt-3">
          {order.tip > 0 && (
            <>
              <div className="flex items-baseline justify-between gap-4">
                <dt>Food and drinks</dt>
                <dd>
                  <Money cents={order.subtotal} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt>Tip</dt>
                <dd>
                  <Money cents={order.tip} />
                </dd>
              </div>
            </>
          )}
          <div className="flex items-baseline justify-between gap-4 text-xl font-bold text-navy">
            <dt className="font-heading">{order.paid ? "Total paid" : cancelled ? "Total" : "Total to pay"}</dt>
            <dd>
              <Money cents={order.total} />
            </dd>
          </div>
          {order.refunded > 0 && (
            <div className="flex items-baseline justify-between gap-4">
              <dt>Refunded</dt>
              <dd>
                <Money cents={order.refunded} />
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-1 text-base text-charcoal/75">
          Prices include sales tax.
          {!order.paid && !cancelled && (order.kind === "dineIn" ? " Please pay your server when you are ready." : " Please pay at the counter.")}
        </p>
        {hasGlutenFree(items) && <GlutenFreeNotice className="mt-3" />}
      </Panel>

      <Panel className="mt-5">
        <PanelTitle>{pickup ? "Where to pick up" : "Mack\u2019s Pizza"}</PanelTitle>
        <p className="mt-2">
          {site.address.street}, {site.address.cityStateZip}
          <br />
          <span className="italic">{site.address.note}</span>
        </p>
        <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          <a href={site.address.mapUrl} className={linkClass}>
            Get directions
          </a>
          <a href={site.phone.href} className={`${linkClass} whitespace-nowrap`}>
            Call {site.phone.display}
          </a>
        </p>
      </Panel>

      {!cancelled && pickup && (
        <div className="mt-5">
          {order.canCancel ? (
            confirming ? (
              <Panel>
                <p className="text-xl font-bold">Cancel this order?</p>
                <p className="mt-1">{paidByCard ? `We will refund ${formatMoney(order.total - order.refunded)} to your card.` : "Nothing has been charged."}</p>
                {cancelProblem && (
                  <Notice tone="problem" className="mt-3">
                    {cancelProblem}
                  </Notice>
                )}
                <div className="mt-4 grid gap-3 sm:flex sm:flex-wrap">
                  <Button look="danger" disabled={cancelling} onClick={() => void cancel()}>
                    {cancelling ? "Canceling…" : "Yes, cancel my order"}
                  </Button>
                  <Button look="secondary" disabled={cancelling} onClick={() => setConfirming(false)}>
                    Keep my order
                  </Button>
                </div>
              </Panel>
            ) : (
              <Button look="danger" onClick={() => setConfirming(true)}>
                Cancel this order
              </Button>
            )
          ) : (
            <p className="text-charcoal/80">
              Need to change or cancel this order? Please call us at{" "}
              <a href={site.phone.href} className={`${linkClass} whitespace-nowrap`}>
                {site.phone.display}
              </a>
              .
            </p>
          )}
          {cancelProblem && !(order.canCancel && confirming) && (
            <Notice tone="problem" className="mt-3">
              {cancelProblem}
            </Notice>
          )}
        </div>
      )}

      <p className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
        <LinkButton href={order.kind === "pickup" ? "/order" : order.kind === "walkIn" ? "/counter" : `/t/${order.table ?? ""}`} look="secondary">
          {pickup ? "Start another order" : "Order something else"}
        </LinkButton>
        {key === "" && (
          <LinkButton href="/account" look="quiet">
            Back to my account
          </LinkButton>
        )}
      </p>
    </OrderPage>
  );
}
