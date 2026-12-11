"use client";

/** The panel that opens when an order on the board is tapped. */

import { useEffect, useState, type ReactNode } from "react";
import { api, problemMessage } from "@/lib/api";
import type { BoardOrder } from "@/lib/board";
import { formatTime } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { formatDay } from "@/lib/time";
import { useStaff } from "./StaffGate";

export type OrderDetail = BoardOrder & { date: string; email?: string; shorthand: string };
type Detail = OrderDetail;

export default function OrderDrawer({
  orderId,
  onClose,
  onChanged,
  footer,
}: {
  orderId: string;
  onClose: () => void;
  onChanged: () => void;
  /** Extra controls under the order (refunds and the log on the order history screen). Call `update` with the order after changing it. */
  footer?: (order: OrderDetail, update: (order: OrderDetail) => void) => ReactNode;
}) {
  const staff = useStaff();
  const [order, setOrder] = useState<Detail | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ order: Detail }>(`/api/staff/orders/${orderId}`)
      .then((data) => {
        if (!alive) return;
        setOrder(data.order);
        setText(data.order.shorthand);
      })
      .catch((error) => alive && setProblem(problemMessage(error)));
    return () => {
      alive = false;
    };
  }, [orderId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function act(body: Record<string, unknown>, close = false) {
    setBusy(true);
    setProblem("");
    try {
      const data = await api<{ order: Detail }>(`/api/staff/orders/${orderId}`, body);
      setOrder(data.order);
      setText(data.order.shorthand);
      setConfirmCancel(false);
      onChanged();
      if (close) onClose();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const paidByCard = order?.paid && order.paymentMethod !== "register";
  const cancelled = order?.status === "cancelled";

  return (
    <div className="scrim" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Order" onClick={(event) => event.stopPropagation()}>
        <div className="actions" style={{ justifyContent: "space-between" }}>
          <h2>
            {order ? `${formatTime(order.time)} ${order.table && order.table !== "counter" ? order.table.toUpperCase() : (order.name ?? "Walk-in")}` : "Order"}
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        {!order && !problem && <p className="muted">Loading…</p>}
        {order && (
          <>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              {formatDay(order.date)} · {order.kind === "pickup" ? "Pickup" : order.kind === "dineIn" ? "Dine-in" : "Walk-in"} ·{" "}
              {order.source === "online" ? "ordered online" : "entered by staff"}
              {cancelled && " · CANCELED"}
            </p>
            {(order.phone || order.email) && (
              <p style={{ margin: "6px 0 0" }}>
                {order.name} {order.phone && <a href={`tel:${order.phone.replace(/\D/g, "")}`}>{order.phone}</a>} {order.email}
              </p>
            )}
            <ul className="lines">
              {order.items.map((item) => (
                <li key={item.id}>
                  <span>{item.text}</span>
                  <span>{formatMoney(item.price)}</span>
                </li>
              ))}
              {order.tip > 0 && (
                <li>
                  <span>Tip</span>
                  <span>{formatMoney(order.tip)}</span>
                </li>
              )}
              <li>
                <b>
                  Total{" "}
                  {order.paid
                    ? paidByCard
                      ? "(paid by card online)"
                      : "(paid at the register)"
                    : "(not paid yet)"}
                </b>
                <b>{formatMoney(order.total)}</b>
              </li>
              {order.refunded > 0 && (
                <li>
                  <span>Refunded</span>
                  <span>{formatMoney(order.refunded)}</span>
                </li>
              )}
            </ul>

            {!cancelled && (
              <>
                <label className="field">
                  Change the order
                  <span className="hint">
                    One item per line, with the pickup time and name after the last pie.
                    {order.source === "online" && " For an online order, changes here are for the kitchen: the customer has already paid."}
                  </span>
                  <textarea className="input" value={text} onChange={(event) => setText(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </label>
                <div className="actions">
                  <button type="button" className="btn primary" disabled={busy || text.trim() === "" || text === order.shorthand} onClick={() => act({ action: "edit", text })}>
                    Save changes
                  </button>
                  {!paidByCard && (
                    <button type="button" className="btn" disabled={busy} onClick={() => act({ action: order.paid ? "unpaid" : "paid" })}>
                      {order.paid ? "Mark not paid" : "Mark paid"}
                    </button>
                  )}
                  <button type="button" className="btn" disabled={busy} onClick={() => act({ action: order.status === "done" ? "reopen" : "done" }, order.status !== "done")}>
                    {order.status === "done" ? "Bring back" : "Done, handed over"}
                  </button>
                </div>
                <div className="actions" style={{ marginTop: 18 }}>
                  {!confirmCancel ? (
                    <button type="button" className="btn danger" disabled={busy} onClick={() => setConfirmCancel(true)}>
                      Cancel this order
                    </button>
                  ) : (
                    <>
                      <span>
                        {paidByCard
                          ? staff.can("admin")
                            ? `Cancel and refund ${formatMoney(order.total - order.refunded)} to the card?`
                            : "This order was paid by card. Only an admin can cancel and refund it."
                          : "Take this order off the board?"}
                      </span>
                      {(!paidByCard || staff.can("admin")) && (
                        <button type="button" className="btn danger" disabled={busy} onClick={() => act({ action: "cancel" }, true)}>
                          Yes, cancel it
                        </button>
                      )}
                      <button type="button" className="btn" onClick={() => setConfirmCancel(false)}>
                        Keep it
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}
        {problem && (
          <p className="error" role="alert" style={{ marginTop: 12 }}>
            {problem}
          </p>
        )}
        {order &&
          footer?.(order, (next) => {
            setOrder(next);
            setText(next.shorthand);
          })}
      </aside>
    </div>
  );
}
