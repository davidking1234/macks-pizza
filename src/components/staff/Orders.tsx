"use client";

/**
 * Order history: every order of a day, or a search across days by name,
 * phone, email or order code. Tapping an order opens the same panel as on
 * the board. Admins can also refund a card payment and see who did what.
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import type { BoardOrder } from "@/lib/board";
import { formatMoney } from "@/lib/pricing";
import { addDays, formatClock, formatDay, formatDayShort } from "@/lib/time";
import OrderDrawer, { type OrderDetail } from "./OrderDrawer";
import { Confirm, explain, formatStamp, useRestaurantNow } from "./shared";
import { StaffFrame, useStaff } from "./StaffGate";

type HistoryOrder = BoardOrder & { date: string; email?: string };

const kindNames = { pickup: "Pickup", dineIn: "Dine-in", walkIn: "Walk-in" } as const;

function who(order: HistoryOrder): string {
  if (order.table && order.table !== "counter") return `${order.table.toUpperCase()}${order.name ? ` ${order.name}` : ""}`;
  return order.name ?? "Walk-in";
}

function pies(order: HistoryOrder): number {
  return order.items.reduce((sum, item) => sum + item.pies, 0);
}

function paidWords(order: HistoryOrder): string {
  if (!order.paid) return "Not paid";
  return order.paymentMethod === "register" ? "At the register" : "By card";
}

function statusWords(order: HistoryOrder): string {
  if (order.status === "cancelled") return "Cancelled";
  if (order.status === "done") return "Done";
  const lines = order.items.filter((item) => item.pies > 0);
  if (lines.length > 0 && lines.every((item) => item.stage === "out")) return "Out of the oven";
  if (lines.some((item) => item.stage !== "waiting")) return "In the oven";
  return "Waiting";
}

export default function Orders() {
  const { can, reload } = useStaff();
  const now = useRestaurantNow();
  /** The day being looked at. Null follows today. */
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  /** The search being shown. Empty shows the day. */
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<HistoryOrder[] | null>(null);
  const [shown, setShown] = useState("");
  const [problem, setProblem] = useState("");
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  const date = picked ?? now?.date ?? null;
  const wanted = search ? `q=${encodeURIComponent(search)}` : date ? `date=${date}` : "";

  const load = useCallback(async () => {
    if (!wanted) return;
    try {
      const data = await api<{ orders: HistoryOrder[] }>(`/api/staff/orders?${wanted}`);
      setOrders(data.orders);
      setShown(wanted);
      setProblem("");
    } catch (error) {
      setProblem(explain(error, reload));
    }
  }, [wanted, reload]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  const loading = wanted !== "" && shown !== wanted && !problem;
  const list = useMemo(() => {
    if (!orders) return [];
    // A day reads like the board, earliest first. A search stays newest first.
    return search ? orders : [...orders].sort((a, b) => a.time - b.time || a.createdAt - b.createdAt);
  }, [orders, search]);

  const totals = useMemo(() => {
    const kept = list.filter((order) => order.status !== "cancelled");
    return {
      orders: kept.length,
      pies: kept.reduce((sum, order) => sum + pies(order), 0),
      money: kept.reduce((sum, order) => sum + order.total - order.refunded, 0),
      cancelled: list.length - kept.length,
    };
  }, [list]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(typed.trim());
  }

  function clearSearch() {
    setTyped("");
    setSearch("");
  }

  const isToday = date !== null && date === now?.date;

  return (
    <StaffFrame>
      <div className="daybar">
        {!search && date && (
          <>
            <button type="button" aria-label="Day before" onClick={() => setPicked(addDays(date, -1))}>
              ‹
            </button>
            <span className="day">{isToday ? `Today, ${formatDay(date)}` : formatDay(date)}</span>
            <button type="button" aria-label="Day after" onClick={() => setPicked(addDays(date, 1))}>
              ›
            </button>
            <input
              type="date"
              className="daypick"
              aria-label="Choose a day"
              value={date}
              onChange={(event) => event.target.value && setPicked(event.target.value)}
            />
            {!isToday && (
              <button type="button" onClick={() => setPicked(null)}>
                Back to today
              </button>
            )}
          </>
        )}
        {search && (
          <>
            <span className="day">Search: {search}</span>
            <button type="button" onClick={clearSearch}>
              Back to the day
            </button>
          </>
        )}
      </div>
      <div className="page">
        <div className="inner">
          <form className="card orders-search" onSubmit={submitSearch} role="search">
            <label className="field" htmlFor="orders-q">
              Find an order on any day
              <span className="hint">Type a name, phone number, email or order code.</span>
            </label>
            <div className="entry-line">
              <input id="orders-q" className="input" value={typed} onChange={(event) => setTyped(event.target.value)} autoCapitalize="none" autoCorrect="off" />
              <button className="btn primary" disabled={typed.trim() === ""}>
                Search
              </button>
            </div>
          </form>

          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}

          <div className="card">
            <div className="tiles" aria-live="polite">
              <div className="tile">
                <b>{totals.orders}</b>
                {totals.orders === 1 ? "order" : "orders"}
              </div>
              <div className="tile">
                <b>{totals.pies}</b>
                {totals.pies === 1 ? "pie" : "pies"}
              </div>
              <div className="tile">
                <b>{formatMoney(totals.money)}</b>
                {search ? "in these orders" : "for the day"}
              </div>
              {totals.cancelled > 0 && (
                <div className="tile">
                  <b>{totals.cancelled}</b>
                  cancelled
                </div>
              )}
            </div>
            {search && orders && orders.length >= 200 && <p className="help">Showing the newest 200. Add more of the name or number to narrow it down.</p>}

            {!orders && !problem && <p className="muted">Loading…</p>}
            {orders && list.length === 0 && !loading && <p className="muted">{search ? "No orders match that." : "No orders on this day."}</p>}
            {list.length > 0 && (
              <table className={`table stack orders-table${loading ? " stale" : ""}`}>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Name or table</th>
                    <th>Kind</th>
                    <th>Items</th>
                    <th className="num">Total</th>
                    <th>Paid</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((order) => (
                    <tr key={order.id} className={order.status === "cancelled" ? "cancelled" : undefined} onClick={() => setOpenOrder(order.id)}>
                      <td className="when">
                        {search && <span className="muted">{formatDayShort(order.date)} </span>}
                        {formatClock(order.time)}
                      </td>
                      <td className="name">
                        <button type="button" className="linklike" onClick={() => setOpenOrder(order.id)}>
                          {who(order)}
                        </button>
                      </td>
                      <td data-label="Kind">
                        {kindNames[order.kind]}
                        {order.source === "online" && <span className="chip ol">OL</span>}
                      </td>
                      <td className="items" data-label="Items">
                        {order.items.map((item) => item.text).join(", ")}
                      </td>
                      <td className="num" data-label="Total">
                        {formatMoney(order.total)}
                        {order.refunded > 0 && <span className="muted"> ({formatMoney(order.refunded)} refunded)</span>}
                      </td>
                      <td data-label="Paid">{paidWords(order)}</td>
                      <td data-label="Status">{statusWords(order)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {openOrder && (
        <OrderDrawer
          orderId={openOrder}
          onClose={() => setOpenOrder(null)}
          onChanged={() => void load()}
          footer={
            can("manager")
              ? (order, update) => (
                  <OrderExtras
                    order={order}
                    onRefunded={(next) => {
                      update(next);
                      void load();
                    }}
                  />
                )
              : undefined
          }
        />
      )}
    </StaffFrame>
  );
}

/** Under the order in the panel: the refund box (admins) and the log (managers and admins). */
function OrderExtras({ order, onRefunded }: { order: OrderDetail; onRefunded: (order: OrderDetail) => void }) {
  const staff = useStaff();
  return (
    <>
      {staff.can("admin") && <Refund order={order} onRefunded={onRefunded} />}
      <ActivityLog order={order} />
    </>
  );
}

/** Dollars typed by a person, to cents. Undefined when it is not an amount. */
function toCents(text: string): number | undefined {
  const match = /^\$?\s*(\d{1,5})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function Refund({ order, onRefunded }: { order: OrderDetail; onRefunded: (order: OrderDetail) => void }) {
  const { reload } = useStaff();
  const left = order.total - order.refunded;
  const [amount, setAmount] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");

  const paidByCard = order.paid && order.paymentMethod !== "register";
  if (!paidByCard) return null;

  const cents = amount.trim() === "" ? left : toCents(amount);
  const tooMuch = cents !== undefined && cents > left;
  const valid = cents !== undefined && cents > 0 && !tooMuch;

  async function refund() {
    if (!valid) return;
    setBusy(true);
    setProblem("");
    try {
      const data = await api<{ order: OrderDetail }>(`/api/staff/orders/${order.id}`, { action: "refund", amountCents: cents, alreadyRefunded: order.refunded });
      setDone(`Refunded ${formatMoney(cents)} to the card.`);
      setAmount("");
      onRefunded(data.order);
    } catch (error) {
      setProblem(explain(error, reload));
      // Someone refunded it in the meantime: show the order as it is now.
      if ((error as { status?: number }).status === 409) {
        const fresh = await api<{ order: OrderDetail }>(`/api/staff/orders/${order.id}`).catch(() => undefined);
        if (fresh) onRefunded(fresh.order);
      }
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  return (
    <section className="extras" aria-label="Refund">
      <h3>Refund to the card</h3>
      {left <= 0 ? (
        <p className="muted">This order has been refunded in full ({formatMoney(order.refunded)}).</p>
      ) : (
        <>
          <p className="muted">
            Paid by card: {formatMoney(order.total)}.{order.refunded > 0 && ` Already refunded: ${formatMoney(order.refunded)}.`} Up to {formatMoney(left)} can be
            refunded. A refund does not cancel the order.
          </p>
          <label className="field">
            Amount to refund, in dollars
            <input
              className="input small"
              inputMode="decimal"
              value={amount}
              placeholder={(left / 100).toFixed(2)}
              onChange={(event) => {
                setAmount(event.target.value);
                setAsking(false);
                setDone("");
              }}
            />
          </label>
          {tooMuch && <p className="error">That is more than is left to refund ({formatMoney(left)}).</p>}
          {cents === undefined && <p className="error">Type an amount such as 12.50.</p>}
          {!asking ? (
            <button type="button" className="btn danger" disabled={!valid || busy} onClick={() => setAsking(true)}>
              Refund {valid ? formatMoney(cents) : ""}
            </button>
          ) : (
            <Confirm
              question={`Send ${formatMoney(cents ?? 0)} back to the customer's card? This cannot be undone.`}
              yes={busy ? "Refunding…" : "Yes, refund it"}
              busy={busy}
              onYes={refund}
              onNo={() => setAsking(false)}
            />
          )}
        </>
      )}
      {done && (
        <p className="ok" role="status">
          {done}
        </p>
      )}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

interface Activity {
  id: string;
  at: string;
  actor: string;
  action: string;
}

function ActivityLog({ order }: { order: OrderDetail }) {
  const [log, setLog] = useState<Activity[] | null>(null);
  const [problem, setProblem] = useState("");

  // `order` is a new object after every change, so the log reloads then too.
  useEffect(() => {
    let alive = true;
    api<{ activity: Activity[] }>(`/api/staff/activity?order=${order.id}`)
      .then((data) => {
        if (!alive) return;
        setLog(data.activity);
        setProblem("");
      })
      .catch((error) => alive && setProblem(error instanceof Error ? error.message : "The log could not be loaded."));
    return () => {
      alive = false;
    };
  }, [order]);

  return (
    <section className="extras" aria-label="What happened to this order">
      <h3>What happened to this order</h3>
      <p className="muted">Order code {order.code}</p>
      {problem && <p className="error">{problem}</p>}
      {!log && !problem && <p className="muted">Loading…</p>}
      {log && log.length === 0 && <p className="muted">Nothing has been written down for this order.</p>}
      {log && log.length > 0 && (
        <ul className="log">
          {log.map((entry) => (
            <li key={entry.id}>
              <span className="muted">{formatStamp(entry.at)}</span> <b>{entry.actor}</b> {entry.action}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
