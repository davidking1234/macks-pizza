"use client";

/** The panel that opens when an order on the board is tapped. */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiProblem, api, problemMessage } from "@/lib/api";
import { cardDifference, type BoardOrder } from "@/lib/board";
import { formatTime } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { formatDay } from "@/lib/time";
import { useStaff } from "./StaffGate";
import { useDialogFocus } from "./tour/Tour";

export type OrderDetail = BoardOrder & { date: string; email?: string; shorthand: string; revision: string };
type Detail = OrderDetail;

export default function OrderDrawer({
  orderId,
  readOnly = false,
  onClose,
  onChanged,
  footer,
}: {
  orderId: string;
  readOnly?: boolean;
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
  const [override, setOverride] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  useDialogFocus(drawer);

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

  const dirty = order !== null && text !== order.shorthand;
  const requestClose = useCallback(() => {
    if (!dirty || window.confirm("Discard your unsaved changes to this order?")) onClose();
  }, [dirty, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing && !event.repeat) requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  async function act(body: Record<string, unknown>, close = false) {
    if (readOnly || busy) return;
    setBusy(true);
    setProblem("");
    setOverride(false);
    try {
      const data = await api<{ order: Detail }>(`/api/staff/orders/${orderId}`, { ...body, revision: order?.revision });
      setOrder(data.order);
      setText(data.order.shorthand);
      setConfirmCancel(false);
      onChanged();
      if (close) onClose();
    } catch (error) {
      setOverride(error instanceof ApiProblem && error.data.override === true);
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const paidByCard = order?.paid && order.paymentMethod !== "register";
  const cancelled = order?.status === "cancelled";

  return (
    <div className="scrim" onClick={requestClose}>
      <aside ref={drawer} className="drawer" role="dialog" aria-modal="true" aria-label="Order" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-heading">
          <h2>
            {order ? `${formatTime(order.time)} ${order.table && order.table !== "counter" ? order.table.toUpperCase() : (order.name ?? "Walk-in")}` : "Order"}
          </h2>
          <button type="button" className="btn" onClick={requestClose}>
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
            {!cancelled && cardDifference(order) !== 0 && <p className="notice bad">
              The items now cost {formatMoney(Math.abs(cardDifference(order)))} {cardDifference(order) > 0 ? "more" : "less"} than the original purchase.
              Check refunds and register payments before settling the difference.
            </p>}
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

            {readOnly && <p role="alert">Updates stopped. Wait for the board to reconnect before saving.</p>}
            {!cancelled && (
              <>
                <label className="field">
                  Change the order
                  <span className="hint">
                    {order.source === "online"
                      ? "Leave the name and customer notes out. We keep them with the order."
                      : "One item per line. Keep the name and any pickup time."}
                    {paidByCard && " Changes don’t adjust the card payment. Settle any difference at the register."}
                    {order.items.some(item => item.stage !== "waiting") && " The kitchen has started this order. Tell them about any changes."}
                  </span>
                  <textarea className="input" value={text} onChange={(event) => { setText(event.target.value); setOverride(false); setProblem(""); }} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </label>
                <div className="actions order-actions">
                  <button type="button" className="btn primary" disabled={readOnly || busy || text.trim() === "" || !dirty} onClick={() => act({ action: "edit", text })}>
                    Save changes
                  </button>
                  {!paidByCard && (
                    <button type="button" className="btn" disabled={readOnly || busy} onClick={() => act({ action: order.paid ? "unpaid" : "paid" })}>
                      {order.paid ? "Mark not paid" : "Mark paid"}
                    </button>
                  )}
                  <button type="button" className="btn" disabled={readOnly || busy} onClick={() => act({ action: order.status === "done" ? "reopen" : "done" }, order.status !== "done")}>
                    {order.status === "done" ? "Bring back" : "Done, handed over"}
                  </button>
                </div>
                <div className="actions" style={{ marginTop: 18 }}>
                  {!confirmCancel ? (
                    <button type="button" className="btn danger" disabled={readOnly || busy} onClick={() => setConfirmCancel(true)}>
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
                        <button type="button" className="btn danger" disabled={readOnly || busy} onClick={() => act({ action: "cancel" }, true)}>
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
        {override && (
          <button type="button" className="btn danger" disabled={readOnly || busy} onClick={() => act({ action: "edit", text, override: true })}>
            Save over the limit
          </button>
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
