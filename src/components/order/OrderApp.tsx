"use client";

/**
 * The ordering page: the menu, the pie builder and the checkout, for an
 * online pickup order (`/order`), a table (`/t/b2`) or the counter
 * (`/counter`). The step being shown is kept in the address (`?view=`), so
 * the phone's back button goes back a step instead of leaving the page.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { sizes } from "@/data/menu";
import { site } from "@/data/site";
import { api, problemMessage } from "@/lib/api";
import { addLine, cartCount, cartPies, cartTotal, replaceLine, setHalfStyles, setWholeStyle, type CartLine, type StyleId } from "@/lib/cart";
import type { Account, CustomerInfo, OrderConfig, PaymentConfig, PlacedOrder, TableConfig } from "@/lib/customer-api";
import { newPie, type PieItem, type SliceItem } from "@/lib/order";
import { tableName } from "@/lib/tables";
import { tableKey } from "./table-key";
import { useCart } from "./cart-store";
import CartLines, { cartProblem } from "./CartLines";
import Checkout, { type CheckoutForm } from "./Checkout";
import OrderMenu from "./OrderMenu";
import { estimate, usePickupTimes } from "./PickupEstimate";
import PieBuilder from "./PieBuilder";
import SliceBuilder from "./SliceBuilder";
import { Button, linkClass, Loading, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle } from "./ui";

/** Where the order is being placed from. */
export type OrderWhere = { kind: "pickup" } | { kind: "dineIn"; table: string } | { kind: "walkIn" };

/** What the page needs to know before anyone can order, whichever way they are ordering. */
export interface Shop {
  practice: boolean;
  /** False when this kind of ordering is switched off or the kitchen is closed. */
  open: boolean;
  closedMessage?: string;
  tipPercents: number[];
  /** The most pies in one online order. No limit inside the restaurant. */
  maxPies: number | null;
  soldOut: string[];
  payment: PaymentConfig;
  /** True when the order is paid by card as it is placed. False means paying staff later. */
  payOnPhone: boolean;
  customer: CustomerInfo | null;
}

/**
 * What the server already knew when it built the page (see `getOrderStart`),
 * so the menu can be on screen before the browser has asked anything.
 */
export interface ShopStart {
  practice: boolean;
  onlineOrdering: boolean;
  closedMessage?: string;
  maxPies: number;
  soldOut: string[];
}

/** The part of `Shop` the menu and the pie builder need. Checkout waits for the whole of it. */
type ShopLook = Pick<Shop, "practice" | "open" | "closedMessage" | "maxPies" | "soldOut" | "payOnPhone"> & {
  /** `undefined` until the server has said who is signed in. */
  customer?: CustomerInfo | null;
};

function lookFrom(start: ShopStart): ShopLook {
  return { practice: start.practice, open: start.onlineOrdering, closedMessage: start.closedMessage, maxPies: start.maxPies, soldOut: start.soldOut, payOnPhone: true };
}

async function loadShop(where: OrderWhere): Promise<Shop> {
  const kind = where.kind;
  if (kind === "pickup") {
    const config = await api<OrderConfig>("/api/order/config");
    return {
      practice: config.practice,
      open: config.onlineOrdering,
      closedMessage: config.closedMessage,
      tipPercents: config.tipPercents,
      maxPies: config.maxPies,
      soldOut: config.soldOut,
      payment: config.payment,
      payOnPhone: true,
      customer: config.customer,
    };
  }
  const table = where.kind === "dineIn" ? where.table : "";
  const [config, account] = await Promise.all([
    api<TableConfig>(`/api/table/config?mode=${kind}&table=${table}&k=${encodeURIComponent(tableKey(table || "counter"))}`),
    api<Account>("/api/account").catch(() => null),
  ]);
  return {
    practice: config.practice,
    open: config.open,
    closedMessage: config.message,
    tipPercents: config.tipPercents,
    maxPies: null,
    soldOut: config.soldOut,
    payment: config.payment,
    payOnPhone: config.payOnPhone,
    customer: account?.customer ?? null,
  };
}

type Draft = { lineId?: string; pie: PieItem } | { lineId?: string; slice: SliceItem };
type View = "menu" | "pie" | "slice" | "checkout";

const titles: Record<OrderWhere["kind"], string> = {
  pickup: "Order for Pickup",
  dineIn: "Order at Your Table",
  walkIn: "Order at the Counter",
};

export default function OrderApp({ where, start }: { where: OrderWhere; start?: ShopStart }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div ref={root}>
      <OrderSteps where={where} start={start} root={root} />
    </div>
  );
}

const nothing = () => {};

/**
 * The pickup order page as the server sends it: the menu itself, so a slow
 * phone shows it at once. It looks the same as the real page with an empty
 * cart, which takes over as soon as the browser is ready.
 */
export function OrderFirstLook({ start }: { start: ShopStart }) {
  const where: OrderWhere = { kind: "pickup" };
  const look = lookFrom(start);
  if (!look.open) return <ClosedView kind="pickup" message={look.closedMessage} />;
  return <MenuView where={where} look={look} lines={[]} again={null} added="" blocked={false} onLines={nothing} onPie={nothing} onSlice={nothing} onEdit={nothing} onCheckout={nothing} />;
}

function OrderSteps({ where, start, root }: { where: OrderWhere; start?: ShopStart; root: RefObject<HTMLDivElement | null> }) {
  const kind = where.kind;
  const table = where.kind === "dineIn" ? where.table : undefined;
  const pickup = kind === "pickup";
  const mode = pickup ? "pickup" : "inPerson";
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const asked = search.get("view");
  const again = search.get("again");
  const { lines, setLines } = useCart(kind);

  const [shop, setShop] = useState<Shop | null>(null);
  const [loadProblem, setLoadProblem] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [added, setAdded] = useState("");
  const [form, setForm] = useState<CheckoutForm>({ name: "", phone: "", email: "", tip: { kind: "unset" } });

  const load = useCallback(() => {
    loadShop(kind === "dineIn" ? { kind, table: table! } : { kind })
      .then((found) => {
        setShop(found);
        setLoadProblem("");
        if (found.customer) {
          const { name, email, phone } = found.customer;
          setForm((current) => ({ ...current, name: current.name || name, email: current.email || email, phone: current.phone || (phone ?? "") }));
        }
      })
      .catch((error) => setLoadProblem(problemMessage(error)));
  }, [kind, table]);
  useEffect(load, [load]);

  const view: View =
    asked === "checkout" || asked === "pie" ? asked : asked === "slice" && !pickup ? "slice" : "menu";

  // Moving between steps: start each step at the top, and come back to the
  // menu where it was left.
  const menuScroll = useRef(0);
  const shownView = useRef<View | null>(null);
  useEffect(() => {
    if (shownView.current !== null && shownView.current !== view) {
      window.scrollTo(0, view === "menu" ? menuScroll.current : 0);
      // Next.js keeps pages the customer has left in the document, hidden, so
      // the heading is looked for inside this page only.
      root.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    }
    shownView.current = view;
  }, [view, root]);

  function show(next: Exclude<View, "menu">) {
    if (view === "menu") menuScroll.current = window.scrollY;
    // Check again what is open and sold out before taking payment.
    if (next === "checkout") load();
    window.history.pushState({ macksStep: true }, "", `${pathname}?view=${next}`);
  }

  /** Back one step. Uses the browser's own history when this page put the step there. */
  function goBack() {
    const state = window.history.state as { macksStep?: boolean } | null;
    if (state?.macksStep) window.history.back();
    else window.history.replaceState(null, "", pathname);
  }

  if (loadProblem && !shop) {
    return (
      <OrderPage narrow>
        <PageTitle>{titles[kind]}</PageTitle>
        <Notice tone="problem" className="mt-6">
          {loadProblem}
        </Notice>
        <Button className="mt-4" onClick={load}>
          Try again
        </Button>
      </OrderPage>
    );
  }
  // Until the server answers, the menu is drawn from what it knew when it built the page.
  const look: ShopLook | null = shop ?? (start ? lookFrom(start) : null);
  if (!look) return <Loading />;
  if (!look.open) return <ClosedView kind={kind} message={look.closedMessage} />;
  // The cart is in the browser, so wherever this is drawn first it is not known yet: show the menu with nothing in it.
  if (lines === null) return start && view === "menu" ? <OrderFirstLook start={start} /> : <Loading />;

  const firstSize = sizes.find((size) => !look.soldOut.includes(size.id))?.id ?? "large";

  function startPie(style: StyleId | "halves") {
    const blank = newPie(firstSize);
    setDraft({ pie: style === "halves" ? setHalfStyles(blank, "traditional", "white") : setWholeStyle(blank, style) });
    setAdded("");
    show("pie");
  }

  function startSlice() {
    setDraft({ slice: { type: "slice", quantity: 1, toppings: [], notes: [] } });
    setAdded("");
    show("slice");
  }

  function edit(line: CartLine) {
    if (line.item.type === "pie") {
      setDraft({ lineId: line.id, pie: line.item });
      show("pie");
    } else if (line.item.type === "slice") {
      setDraft({ lineId: line.id, slice: line.item });
      show("slice");
    }
  }

  function save(item: PieItem | SliceItem) {
    const current = lines ?? [];
    const lineId = draft?.lineId;
    if (lineId && current.some((line) => line.id === lineId)) {
      setLines(replaceLine(current, lineId, item));
      setAdded("");
    } else {
      setLines(addLine(current, item));
      setAdded(item.type === "pie" ? "Your pie is in the order." : "Your slice is in the order.");
    }
    setDraft(null);
    goBack();
  }

  function placed(order: PlacedOrder) {
    setLines([]);
    router.replace(`/order/${order.code}#k=${encodeURIComponent(order.token)}`);
  }

  if (view === "pie") {
    const pieDraft = draft && "pie" in draft ? draft : null;
    const room = look.maxPies === null ? null : look.maxPies - cartPies(lines, pieDraft?.lineId);
    if (room !== null && room < 1) {
      return (
        <OrderPage narrow>
          <PageTitle>Build your pie</PageTitle>
          <Notice className="mt-6">
            Your order has {look.maxPies} pies, the most we take in one online order. For a bigger order please call{" "}
            <a href={site.phone.href} className="whitespace-nowrap underline">
              {site.phone.display}
            </a>
            .
          </Notice>
          <Button className="mt-4" onClick={goBack}>
            Back to your order
          </Button>
        </OrderPage>
      );
    }
    return (
      <PieBuilder
        key={pieDraft?.lineId ?? "new"}
        initial={pieDraft?.pie ?? newPie(firstSize)}
        editing={Boolean(pieDraft?.lineId)}
        soldOut={look.soldOut}
        room={room}
        onSave={save}
        onCancel={goBack}
      />
    );
  }

  if (view === "slice") {
    const sliceDraft = draft && "slice" in draft ? draft : null;
    return (
      <SliceBuilder
        key={sliceDraft?.lineId ?? "new"}
        initial={sliceDraft?.slice ?? { type: "slice", quantity: 1, toppings: [], notes: [] }}
        editing={Boolean(sliceDraft?.lineId)}
        soldOut={look.soldOut}
        onSave={save}
        onCancel={goBack}
      />
    );
  }

  if (view === "checkout") {
    // Paying needs everything the server knows now, not what it knew when the page was built.
    if (!shop) return <Loading />;
    return (
      <Checkout
        where={where}
        shop={shop}
        lines={lines}
        form={form}
        onForm={setForm}
        onLines={setLines}
        onEdit={edit}
        onBack={goBack}
        onPlaced={placed}
      />
    );
  }

  const blocked = Boolean(cartProblem(lines, mode, look.soldOut, look.maxPies));
  return (
    <MenuView
      where={where}
      look={look}
      lines={lines}
      again={again}
      added={added}
      blocked={blocked}
      onLines={setLines}
      onPie={startPie}
      onSlice={startSlice}
      onEdit={edit}
      onCheckout={() => show("checkout")}
    />
  );
}

function ClosedView({ kind, message }: { kind: OrderWhere["kind"]; message?: string }) {
  const pickup = kind === "pickup";
  return (
    <OrderPage narrow>
      <PageTitle>{titles[kind]}</PageTitle>
      <Notice tone="warning" className="mt-6 text-lg">
        <p className="font-bold">{message || (pickup ? "Online ordering is off right now." : "Ordering by phone is not available right now.")}</p>
        {pickup ? (
          <p className="mt-2">
            To order, please call us at{" "}
            <a href={site.phone.href} className="whitespace-nowrap underline">
              {site.phone.display}
            </a>
            .
          </p>
        ) : (
          // Most of the reasons already say to order with staff.
          !/staff/i.test(message ?? "") && <p className="mt-2">Please order with our staff.</p>
        )}
      </Notice>
      <p className="mt-6">
        <Link href="/menu" className={linkClass}>
          See our menu
        </Link>
      </p>
    </OrderPage>
  );
}

/** The menu with the order beside it (or, on a phone, a bar along the bottom). */
function MenuView({
  where,
  look,
  lines,
  again,
  added,
  blocked,
  onLines,
  onPie,
  onSlice,
  onEdit,
  onCheckout,
}: {
  where: OrderWhere;
  look: ShopLook;
  lines: CartLine[];
  again: string | null;
  /** Said aloud by screen readers after something goes in the order. */
  added: string;
  /** True when something in the order stops it being placed. */
  blocked: boolean;
  onLines: (lines: CartLine[]) => void;
  onPie: (style: StyleId | "halves") => void;
  onSlice: () => void;
  onEdit: (line: CartLine) => void;
  onCheckout: () => void;
}) {
  const kind = where.kind;
  const mode = kind === "pickup" ? "pickup" : "inPerson";
  const pies = cartPies(lines);
  const count = cartCount(lines);
  const total = cartTotal(lines);
  const forecast = usePickupTimes(kind === "pickup" && look.customer !== undefined ? (count ? pies : 1) : null);
  const wait = forecast?.times ? estimate(forecast.times) : forecast?.problem ? "Can’t check the wait. Try again at checkout." : "Checking pickup times…";
  const piesFull = look.maxPies !== null && pies >= look.maxPies;
  return (
    <OrderPage>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <PageTitle>{titles[kind]}</PageTitle>
        {/* Who is signed in is not known until the server answers: the link keeps its place meanwhile. */}
        <Link href="/account" className={`${linkClass} py-2 text-base whitespace-nowrap sm:text-lg ${look.customer === undefined ? "invisible" : ""}`}>
          {look.customer ? "My account" : "Sign in"}
        </Link>
      </div>
      <p className="mt-1 text-base text-pretty sm:text-lg">
        {where.kind === "pickup" && <>{site.address.street} · Pay online by card</>}
        {where.kind === "dineIn" && (
          <>
            You are at <strong>{tableName(where.table)}</strong>. {look.payOnPhone ? "Pay by card when you order." : "Order here and pay your server."}
          </>
        )}
        {where.kind === "walkIn" && <>For takeout. Pay by card when you order.</>}
      </p>
      {kind === "pickup" && <p className="mt-2 text-base leading-snug font-bold text-balance text-navy sm:text-lg" role="status">{wait}</p>}
      {look.practice && <p className="mt-2 text-base italic text-pretty text-charcoal/75">Practice only. No real orders or payments.</p>}
      {again && lines.length > 0 && (
        <Notice tone="good" className="mt-4">
          {again === "some"
            ? "We put what we could from that order in your cart. Some of it cannot be ordered online right now, so please check it."
            : "That order is in your cart. Change anything you like, then check out."}
        </Notice>
      )}

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <OrderMenu mode={mode} soldOut={look.soldOut} lines={lines} piesFull={piesFull} maxPies={look.maxPies} onChange={onLines} onPie={onPie} onSlice={onSlice} />

        <aside className="hidden lg:block" aria-label="Your order">
          <div className="sticky top-4">
            <Panel>
              <PanelTitle>Your order</PanelTitle>
              {lines.length === 0 ? (
                <p className="mt-3 text-charcoal/75">Nothing yet. Choose something from the menu.</p>
              ) : (
                <>
                  <div className="mt-3 max-h-[55vh] overflow-y-auto pr-1">
                    <CartLines lines={lines} mode={mode} soldOut={look.soldOut} maxPies={look.maxPies} onChange={onLines} onEdit={onEdit} />
                  </div>
                  <p className="mt-3 flex items-baseline justify-between border-t border-navy/20 pt-3 text-xl font-bold text-navy">
                    <span className="font-heading">Total</span>
                    <Money cents={total} />
                  </p>
                  <Button className="mt-3 w-full" disabled={blocked} onClick={onCheckout}>
                    Checkout
                  </Button>
                </>
              )}
            </Panel>
          </div>
        </aside>
      </div>

      <p className="sr-only" role="status">
        {added}
      </p>
      {count > 0 && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-8 border-t border-navy/20 bg-cream px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:hidden">
          {kind === "pickup" && <p className="mb-2 text-center text-base leading-tight text-balance text-navy">{wait}</p>}
          <Button className="w-full flex-wrap gap-y-0 max-sm:px-3" onClick={onCheckout}>
            <span>
              Review order <span className="font-heading tabular-nums">({count})</span>
            </span>
            <Money cents={total} className="font-bold" />
          </Button>
        </div>
      )}
    </OrderPage>
  );
}
