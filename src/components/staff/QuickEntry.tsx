"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { api, ApiProblem, problemMessage } from "@/lib/api";
import type { BoardDay, BoardOrder } from "@/lib/board";
import { pieCount } from "@/lib/order";
import { formatTime, pickupNumber, type BoardEntry } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { parseOrder, replacePickupTime, toShorthand } from "@/lib/shorthand";
import { staffKind, staffQuote, type StaffMode } from "@/lib/staff-schedule";
import { tableName } from "@/lib/tables";
import { formatClock, formatDayShort } from "@/lib/time";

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
    <form className="entry" onSubmit={add} autoComplete="off">
      <div className="entry-row">
        <select aria-label="Order type" value={parsed.table ? "dineIn" : mode} disabled={adding || uncertain || !!parsed.table}
          onChange={event => { change(text, event.target.value as StaffMode); input.current?.focus(); }}>
          <option value="auto">Auto</option>
          <option value="pickup">Phone</option>
          <option value="walkIn">Walk-in</option>
          {parsed.table && <option value="dineIn">Dine-in</option>}
        </select>
        <input ref={input} type="text" value={text} maxLength={2000} readOnly={adding || uncertain}
          onChange={event => change(event.target.value)} aria-label="Type an order in shorthand"
          placeholder="P 1/2 pep Jones   or   Mp ga b2   ·   Use / between pies" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="submit" disabled={disabled} className={confirming ? "over-limit" : undefined}>
          {adding ? "Adding…" : uncertain ? "Retry" : confirming ? "Add over limit" : override ? "Review" : "Add"}
        </button>
      </div>
      <div className="preview" aria-live="polite">
        {wrongDay ? <>
          <strong className="warn">This order is for {formatDayShort(draftDay)}. Return to that day{uncertain ? " to check the save." : " or move this draft."}</strong>
          {!uncertain && !adding && <button type="button" className="suggestion" onClick={() => { change(text); setDraftDay(day.date); }}>Use {formatDayShort(day.date)}</button>}
        </> : text.trim() ? (
          <>
            {hasItems && <>
              <b>{phone ? "Pickup" : tableName(parsed.table)}{time !== undefined && !stale && ` ${formatTime(time)}`}{parsed.name && `, ${parsed.name}`}</b>
              {" · "}{count} {count === 1 ? "item" : "items"} · {pies} {pies === 1 ? "pie" : "pies"} · <b>{price}</b>
              {parsed.paid && " · PAID"}{parsed.phone && ` · Call back ${parsed.phone}`}
              {parsed.price.unsure && parsed.amountTyped === undefined && <strong className="warn"> · Check price</strong>}
              <span className="readback">{parsed.items.map(toShorthand).join(" / ")}</span>
              {time !== undefined && !invalid && !stale && <>
                <strong className="promise">{phone ? `Phone #${pickupNumber(time)}` : kind === "dineIn" ? "Dine-in" : "Walk-in"} · {formatClock(time)}
                  {today ? ` · ~${time - day.now.minutes} min` : ` · ${formatDayShort(day.date)}`}</strong>
                {quote.shared && <strong className="chip shared">SHARED, ASK NAME</strong>}
              </>}
            </>}
            {(problem || invalid || override) && <strong className="warn">{problem || invalid || override}</strong>}
            {alternative !== undefined && !stale && !parsed.problems.length && !uncertain &&
              <button className="suggestion" type="button" onClick={() => {
                change(replacePickupTime(text, alternative));
                input.current?.focus();
              }}>Use {formatClock(alternative)}</button>}
          </>
        ) : last && day.date === draftDay ? (
          <b>Saved · {last.name ?? tableName(last.table)} · {last.kind === "pickup" && `Pickup #${pickupNumber(last.time)} · `}
            {formatClock(last.time)} · {formatMoney(last.total)}
            {last.kind === "pickup" && entries.filter(e => e.kind === "pickup" && e.time === last.time).length > 1 && " · Shared, ask name"}</b>
        ) : <span>Phone <b>P ½ pep Jones</b> · Requested time <b>P 715 Kelly</b> · Table <b>Mp ga b2</b> · Walk-in <b>P pep</b></span>}
      </div>
    </form>
  );
}
