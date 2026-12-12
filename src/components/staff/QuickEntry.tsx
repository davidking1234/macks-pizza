"use client";

import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, ApiProblem, problemMessage } from "@/lib/api";
import type { BoardDay, BoardOrder } from "@/lib/board";
import { pieCount } from "@/lib/order";
import { pickupNumber, type BoardEntry } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { parseOrder, replacePickupTime, toShorthand } from "@/lib/shorthand";
import { staffKind, staffQuote, type StaffMode } from "@/lib/staff-schedule";
import { tableName } from "@/lib/tables";
import { formatClock, formatDayShort } from "@/lib/time";
import styles from "./QuickEntry.module.css";

interface Props {
  day: BoardDay;
  entries: BoardEntry[];
  stale: boolean;
  refresh: () => Promise<void>;
}

export default function QuickEntry({ day, entries, stale, refresh }: Props) {
  const [text, setText] = useState("");
  const [draftDay, setDraftDay] = useState(day.date);
  const [mode, setMode] = useState<StaffMode>("auto");
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState("");
  const [last, setLast] = useState<BoardOrder | null>(null);
  const [confirm, setConfirm] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const submission = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const parsed = useMemo(() => parseOrder(text), [text]);
  const pies = pieCount(parsed.items);
  const count = parsed.items.reduce((n, item) => n + item.quantity, 0);
  const kind = staffKind(parsed, mode);
  const phone = kind === "pickup";
  const hasItems = parsed.items.length > 0;
  const quote = staffQuote(day, entries, kind, pies, parsed.time);
  const { time, alternative, override } = quote;
  const invalid = parsed.problems[0] || (!hasItems ? "Start with P, Mp, Gf, Salad…" :
    phone && !parsed.name ? "Add a name (try “for Tom White”), or choose Walk-in." : quote.problem);
  const today = day.date === day.now.date;
  const price = formatMoney(parsed.amountTyped ?? parsed.price.amount);
  const overrideKey = override ? [day.date, time, override].join("/") : "";
  const confirming = !!overrideKey && confirm === overrideKey;
  const wrongDay = !!text.trim() && day.date !== draftDay;
  const disabled = wrongDay || stale || adding || (!uncertain && (!!invalid || time === undefined));

  // An unfinished half can look like a customer's name ("1/2 sg" → "Sg").
  // Don't quote a type, name or total until the shorthand is understood.
  const understood = hasItems && !parsed.problems.length;
  const warning = problem || invalid || override;
  const showTime = time !== undefined && !invalid && !stale && !uncertain;
  const suggestTime = alternative !== undefined && !stale && !parsed.problems.length && !uncertain;

  // If someone scrolled through a long ticket, don't leave a new warning or
  // the next customer's pickup number below the scroll position.
  useLayoutEffect(() => {
    if (preview.current) preview.current.scrollTop = 0;
  }, [text, mode, warning, wrongDay, stale]);

  function change(value: string, next = mode) {
    if (uncertain || adding) return;
    if (!text.trim()) setDraftDay(day.date);
    setMode(next);
    setText(value);
    setProblem("");
    setLast(null);
    setConfirm("");
    submission.current = null;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    if (!uncertain && override && !confirming) {
      setConfirm(overrideKey);
      return;
    }
    setAdding(true);
    setProblem("");
    submission.current ??= crypto.randomUUID();
    try {
      const { order } = await api<{ order: BoardOrder }>("/api/staff/orders", {
        text, date: day.date, mode, expectedTime: time, override: confirming, requestId: submission.current,
      }, undefined, AbortSignal.timeout(15000));
      if (!order?.id) throw new Error("Check the board.");
      setText("");
      setMode("auto");
      setConfirm("");
      setUncertain(false);
      submission.current = null;
      setLast(order);
      input.current?.focus();
      await refresh();
    } catch (error) {
      const unknown = !(error instanceof ApiProblem) || !error.status || error.status >= 500;
      setUncertain(unknown);
      setProblem(unknown ? "No answer. Check the board, then retry this same order once connected." : problemMessage(error));
      setConfirm("");
      await refresh();
    } finally {
      setAdding(false);
    }
  }

  return (
    <form className={`entry ${styles.entry}`} onSubmit={add} autoComplete="off">
      <div className={`entry-row ${styles.row}`}>
        <select aria-label="Order type" value={parsed.table ? "dineIn" : mode} disabled={adding || uncertain || !!parsed.table}
          onChange={event => { change(text, event.target.value as StaffMode); input.current?.focus(); }}>
          <option value="auto">Auto</option>
          <option value="pickup">Phone</option>
          <option value="walkIn">Walk-in</option>
          {parsed.table && <option value="dineIn">Dine-in</option>}
        </select>
        <input ref={input} type="text" value={text} maxLength={2000} readOnly={adding || uncertain}
          onChange={event => change(event.target.value)} aria-label="Type an order in shorthand"
          enterKeyHint="done" placeholder="P ½ pep Jones" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="submit" disabled={disabled} className={confirming ? `over-limit ${styles.confirm}` : undefined}>
          {adding ? "Adding…" : uncertain ? "Retry" : confirming ? "Add over limit" : override && !invalid ? "Review" : "Add"}
        </button>
      </div>
      <div className={`preview ${styles.preview}`} aria-live="polite">
        <div className={styles.details} ref={preview} role="region" aria-label="Order preview" tabIndex={0}>
          {stale ? (
            <strong className={styles.warn}>Waiting for the board. Keep this draft and check the connection before adding.</strong>
          ) : wrongDay ? (
            <strong className={styles.warn}>This order is for {formatDayShort(draftDay)}. Return to that day{uncertain ? " to check the save." : " or move this draft."}</strong>
          ) : text.trim() ? (
            <>
              {warning && <strong className={styles.warn}>{warning}</strong>}
              {understood && (
                <div className={styles.summary}>
                  <span>
                    <b>{phone ? "Pickup" : tableName(parsed.table)}{parsed.name && ` · ${parsed.name}`}</b>
                    {" · "}{count} {count === 1 ? "item" : "items"} · {pies} {pies === 1 ? "pie" : "pies"} · <b>{price}</b>
                    {parsed.paid && " · PAID"}
                    {parsed.price.unsure && parsed.amountTyped === undefined && <strong className={styles.warn}> · Check price</strong>}
                  </span>
                  {showTime && (
                    <span>
                      <strong className={styles.promise}>{phone ? `#${pickupNumber(time)}` : kind === "dineIn" ? "Dine-in" : "Walk-in"} · {formatClock(time)}
                        {today ? ` · ~${time - day.now.minutes} min` : ` · ${formatDayShort(day.date)}`}</strong>
                      {quote.shared && <> <strong className="chip shared">SHARED, ASK NAME</strong></>}
                    </span>
                  )}
                </div>
              )}
              {hasItems && <div className={styles.readback}>
                {!understood && "So far · "}{parsed.items.map(toShorthand).join(" / ")}
                {parsed.phone && ` · Call back ${parsed.phone}`}
              </div>}
            </>
          ) : last && day.date === draftDay ? (
            <b className={styles.saved}>Saved · {last.name ?? tableName(last.table)} · {last.kind === "pickup" && `Pickup #${pickupNumber(last.time)} · `}
              {formatClock(last.time)} · {formatMoney(last.total)}
              {last.kind === "pickup" && entries.filter(e => e.kind === "pickup" && e.time === last.time).length > 1 && " · Shared, ask name"}</b>
          ) : (
            <div className={styles.hints}>
              <span>Phone <b>P ½ pep Jones</b></span>
              <span>Later <b>P 715 Kelly</b></span>
              <span>Table <b>Mp ga b2</b></span>
              <span>Walk-in <b>P pep</b></span>
              <span>Use <b>/</b> between pies</span>
            </div>
          )}
        </div>
        {wrongDay ? !stale && !uncertain && !adding && (
          <button type="button" onClick={() => { change(text); setDraftDay(day.date); }}>Use {formatDayShort(day.date)}</button>
        ) : text.trim() && suggestTime && (
          <button type="button" disabled={adding} onClick={() => {
            change(replacePickupTime(text, alternative));
            input.current?.focus();
          }}>Use {formatClock(alternative)}</button>
        )}
      </div>
    </form>
  );
}
