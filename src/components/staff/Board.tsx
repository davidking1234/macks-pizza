"use client";

/**
 * The live order board: the day as a list of five-minute blocks, like the
 * Google Doc it replaces. Every device showing it asks the server for news
 * every few seconds, so a stamp on one tablet shows up on the others.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, problemMessage } from "@/lib/api";
import { cardDifference, blockOf, boardBlocks, boardCounts, orderFinished, type BoardDay, type BoardItem, type BoardOrder } from "@/lib/board";
import { pieCount, type PieStage } from "@/lib/order";
import { formatTime, pickupNumber } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { staffQuote } from "@/lib/staff-schedule";
import QuickEntry from "./QuickEntry";
import { addDays, formatClock, formatDay, formatDayShort } from "@/lib/time";
import OrderDrawer from "./OrderDrawer";
import { keepSeen, lastSeen } from "./seen";
import { StaffFrame, StaffPanel, useCompactStaff, useStaff } from "./StaffGate";

const POLL_MS = 3000;
type Layout = "list" | "columns";

function remembered(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(key) ?? fallback;
}

/** A short two-note chime for a new online order. */
function chime(context: AudioContext) {
  for (const [index, frequency] of [880, 1175].entries()) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + index * 0.16;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.45);
  }
}

/**
 * The chime, kept outside the screen itself: once someone has switched the
 * sound on, it stays on while they look at other staff screens and come back.
 */
const speaker: { on: boolean; context: AudioContext | null } = { on: false, context: null };

export default function Board() {
  const { reload, can } = useStaff();
  const compact = useCompactStaff();
  // Coming back to the board shows today as it was a moment ago, while a fresh look is on its way.
  const [day, setDay] = useState<BoardDay | null>(() => lastSeen<BoardDay>("board"));
  /** The day being looked at. Null follows today. */
  const [date, setDate] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  // Preferences are kept on the device: each tablet can have its own. The board is
  // only ever drawn in the browser (the sign-in check comes first), so they can be read at once.
  const [layout, setLayout] = useState<Layout>(() => (remembered("macks.board.layout", "list") === "columns" ? "columns" : "list"));
  const [hideDone, setHideDone] = useState(() => remembered("macks.board.hideDone", "") === "1");
  const [sound, setSound] = useState(() => speaker.on);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [stale, setStale] = useState(true);
  const [connected, setConnected] = useState(false);
  const [busyItems, setBusyItems] = useState<Set<string>>(new Set());
  const loading = useRef<AbortController | null>(null);
  const lastDay = useRef(date);
  const lastSync = useRef(0);

  const dayRef = useRef<BoardDay | null>(day);
  const known = useRef<Set<string> | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const scrolled = useRef<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      if (lastDay.current !== date || (!force && loading.current)) return;
      loading.current?.abort();
      const controller = new AbortController();
      loading.current = controller;
      const current = dayRef.current;
      const params = new URLSearchParams();
      if (date) params.set("date", date);
      if (!force && current && (!date || current.date === date)) {
        params.set("v", String(current.version));
        params.set("seenDate", current.date);
        params.set("settings", current.settingsVersion);
      }
      try {
        const data = await api<BoardDay | { same: true; now: BoardDay["now"] }>(`/api/staff/board?${params}`, undefined, undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]));
        if (controller.signal.aborted) return;
        lastSync.current = Date.now();
        setConnected(true);
        setStale(false);
        if ("same" in data) {
          if (current && (current.now.minutes !== data.now.minutes || current.now.date !== data.now.date)) {
            // Midnight, or the practice clock was moved to another day.
            if (!date && current.date !== data.now.date) {
              // Forget what we have, so the next look loads the new day.
              dayRef.current = null;
              return;
            }
            const next = { ...current, now: data.now };
            dayRef.current = next;
            setDay(next);
          }
          return;
        }
        // Chime and highlight online orders that were not here a moment ago.
        const ids = new Set(data.orders.map((order) => order.id));
        if (known.current && dayRef.current?.date === data.date) {
          const arrived = data.orders.filter((order) => !known.current!.has(order.id) && order.source === "online" && order.status === "open");
          if (arrived.length > 0) {
            setFresh((before) => new Set([...before, ...arrived.map((order) => order.id)]));
            if (speaker.on && speaker.context) chime(speaker.context);
          }
        }
        known.current = ids;
        dayRef.current = data;
        setDay(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        setStale(true);
        const status = (error as { status?: number }).status;
        if (status === 401) reload();
      } finally {
        if (loading.current === controller) loading.current = null;
      }
    },
    [date, reload],
  );

  useEffect(() => {
    lastDay.current = date;
    known.current = null;
    const first = window.setTimeout(() => void load(true), 0);
    const timer = window.setInterval(() => {
      if (Date.now() - lastSync.current > 12000) setStale(true);
      if (!document.hidden) void load();
    }, POLL_MS);
    const wake = () => {
      if (Date.now() - lastSync.current > 12000) setStale(true);
      if (!document.hidden) void load(true);
    };
    const disconnected = () => setStale(true);
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      loading.current?.abort();
      loading.current = null;
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", wake);
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [load, date]);

  useEffect(() => {
    if (day && day.date === day.now.date) keepSeen("board", day);
  }, [day]);

  const blocks = useMemo(() => (day ? boardBlocks(day, { hideDone }) : []), [day, hideDone]);
  const counts = useMemo(() => (day ? boardCounts(day) : { waiting: 0, inOven: 0, out: 0 }), [day]);
  const entries = useMemo(() => day ? [
    ...day.held, ...day.orders.filter(order => order.status === "open" || order.status === "done")
      .map(order => ({ kind: order.kind, time: order.time, pies: pieCount(order.items.map(item => item.item)) })),
  ] : [], [day]);
  const sharedNumbers = useMemo(() => {
    const seen = new Set<number>();
    const shared = new Set<number>();
    for (const order of entries) {
      if (order.kind !== "pickup") continue;
      if (seen.has(order.time)) shared.add(order.time);
      seen.add(order.time);
    }
    return shared;
  }, [entries]);
  const next = day && staffQuote(day, entries, "pickup", 1).time;
  const changingDate = !!day && day.date !== (date ?? day.now.date);
  const readOnly = stale || changingDate;
  const isToday = day ? day.date === day.now.date : true;
  const nowBlock = day && isToday ? blockOf(day.now.minutes) : -1;

  const jumpToNow = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const target = board.querySelector<HTMLElement>(".block.is-now") ?? board.querySelector<HTMLElement>(".block.after-now");
    target?.scrollIntoView({ block: "start", inline: "start" });
  }, []);

  // A board that was hidden behind another staff screen has lost its place, so find it again on return.
  useEffect(
    () => () => {
      scrolled.current = null;
    },
    [],
  );

  // Open each day at the current time, once. Done before the screen is drawn, so the board is never seen at the wrong time first.
  useLayoutEffect(() => {
    if (day && scrolled.current !== `${day.date}-${layout}`) {
      scrolled.current = `${day.date}-${layout}`;
      jumpToNow();
    }
  }, [day, layout, jumpToNow]);

  function chooseLayout(next: Layout) {
    setLayout(next);
    window.localStorage.setItem("macks.board.layout", next);
  }

  function toggleHideDone() {
    const next = !hideDone;
    setHideDone(next);
    window.localStorage.setItem("macks.board.hideDone", next ? "1" : "");
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    speaker.on = next;
    if (next) {
      // Browsers only allow sound after a tap, so the first chime plays here.
      speaker.context ??= new AudioContext();
      void speaker.context.resume();
      chime(speaker.context);
    }
  }

  async function stamp(item: BoardItem, stage: PieStage) {
    if (readOnly || busyItems.has(item.id)) return;
    setBusyItems(before => new Set(before).add(item.id));
    try {
      await api(`/api/staff/items/${item.id}`, { stage, expected: item.stage }, undefined, AbortSignal.timeout(10000));
    } catch (error) {
      setProblem(`Check ${item.text} before tapping again. ${problemMessage(error)}`);
    } finally {
      await load(true);
      setBusyItems(before => { const next = new Set(before); next.delete(item.id); return next; });
    }
  }

  async function toggleBlock(block: number, closed: boolean) {
    if (!day) return;
    try {
      await api("/api/staff/blocks", { date: day.date, block, closed });
    } catch (error) {
      setProblem(problemMessage(error));
    }
    void load(true);
  }

  async function pauseOnline(closed: boolean) {
    if (!day) return;
    try {
      await api("/api/staff/blocks", { date: day.date, all: true, closed });
    } catch (error) {
      setProblem(problemMessage(error));
    }
    void load(true);
  }

  const remaining = day?.window
    ? Array.from({ length: (day.window.lastBlock - day.window.firstBlock) / 5 + 1 }, (_, index) => day.window!.firstBlock + index * 5).filter(
        (block) => !isToday || block >= nowBlock,
      )
    : [];
  const allPaused = remaining.length > 0 && remaining.every((block) => day!.closedBlocks.includes(block));

  const dateControls = day && (
    <div className="date-controls">
      <button type="button" aria-label="Day before" onClick={() => setDate(addDays(day.date, -1))}>‹</button>
      <span className="day">{isToday && "Today, "}{formatDayShort(day.date)}</span>
      <button type="button" aria-label="Day after" onClick={() => setDate(addDays(day.date, 1))}>›</button>
    </div>
  );
  const options = (
    <div className="board-options">
      <button type="button" aria-pressed={hideDone} onClick={toggleHideDone}>
        Hide finished
      </button>
      <button type="button" aria-pressed={layout === "columns"} onClick={() => chooseLayout(layout === "columns" ? "list" : "columns")}>
        Side by side
      </button>
      {/* The label says what a tap does, so it is not a pressed/unpressed button; "on" keeps it highlighted while sound is on. */}
      <button type="button" className={sound ? "on" : undefined} onClick={toggleSound}>
        {sound ? "Turn sound off" : "Turn sound on"}
      </button>
      {day && can("manager") && <button type="button" onClick={() => window.print()}>Print open orders</button>}
      {day?.window && remaining.length > 0 && (
        <button type="button" className={allPaused ? "btn danger" : "pause-orders"} disabled={readOnly} onClick={() => pauseOnline(!allPaused)}>
          {allPaused ? "Online orders paused: turn back on" : "Pause online orders"}
        </button>
      )}
    </div>
  );

  return (
    <StaffFrame
      bar={
        day && (
          <>
            <span className="clock" title={day.now.pretend ? "Practice time" : undefined}>
              {formatClock(day.now.minutes)}
            </span>
            <div className="stats" aria-label="Pies on this board">
              <span className="stat">
                <b>{counts.waiting}</b>waiting
              </span>
              <span className="stat">
                <b>{counts.inOven}</b>in oven
              </span>
              <span className="stat">
                <b>{counts.out}</b>out
              </span>
            </div>
          </>
        )
      }
    >
      <div className={`daybar board-controls${compact ? " compact" : ""}${isToday ? "" : " another-day"}`}>
        {compact && day ? (
          <StaffPanel title="Change day" label={<>
            <span>{isToday ? "Today" : "Viewing"} ▾</span>
            <b>{formatDayShort(day.date)}</b>
          </>}>
            {dateControls}
            {!isToday && <button type="button" onClick={() => setDate(null)}>Back to today</button>}
          </StaffPanel>
        ) : dateControls}
        {!isToday && <button type="button" onClick={() => setDate(null)}>Back to today</button>}
        <span className="wait-quote">
          {day && !readOnly && isToday && (next != null ? (
            <><span>1 pie · ~{next - day.now.minutes} min</span> <b>#{pickupNumber(next)} · {formatClock(next)}</b></>
          ) : "No pickup times left")}
        </span>
        {isToday && (
          <button type="button" className="jump" aria-label="Jump to now" onClick={jumpToNow}>
            {compact ? "Now" : "Jump to now"}
          </button>
        )}
        {compact ? (
          <StaffPanel title="Board options" label={allPaused ? "Paused" : "Options"}>
            {options}
            {allPaused && <p>Turning online orders back on reopens every remaining time, including times you closed separately.</p>}
          </StaffPanel>
        ) : options}
      </div>
      {compact && allPaused && <div className="notice bad" role="status">Online orders paused. Open Options to resume.</div>}
      {stale && day && (
        <div className="notice bad" role="alert">
          {connected ? `Updates stopped. Last board at ${formatClock(day.now.minutes)}. Keep this open. Use paper and check online orders on another connection.` : "Checking the last board. Wait for a fresh copy before taking orders."}
          {" "}Reconnecting…
        </div>
      )}
      {stale && !day && <div className="notice" role="status">Connecting to the kitchen… If the board won’t load, check the internet and use paper.</div>}
      {problem && (
        <div className="notice bad" role="alert">
          {problem} <button className="btn" onClick={() => setProblem("")}>Dismiss</button>
        </div>
      )}
      {day && !day.window && <div className="notice">Closed on this day. Check the hours or choose another day.</div>}
      {day && day.window && !day.onlineOrdering && <div className="notice">Online ordering is switched off in Settings.</div>}

      <div className={`board ${layout}`} ref={boardRef}>
        <div className="sheet">
          {!day && <p className="empty-day">Loading the board…</p>}
          {day && blocks.length === 0 && <p className="empty-day">No orders on this day.</p>}
          {day &&
            blocks.map((block) => {
              const closed = day.closedBlocks.includes(block.start);
              const inWindow = day.window !== null && block.start >= day.window.firstBlock && block.start <= day.window.lastBlock;
              const classes = ["block", block.start === nowBlock ? "is-now" : "", block.start > nowBlock ? "after-now" : "", block.orders.length === 0 ? "empty" : ""];
              return (
                <section key={block.start} className={classes.filter(Boolean).join(" ")} aria-label={`${formatTime(block.start)} block`}>
                  <div className="block-head">
                    <span className="block-time">{formatTime(block.start)}</span>
                    {block.start === nowBlock && <span className="now-tag">NOW</span>}
                    <span className={`count${block.pies >= day.limits.max ? " full" : ""}`}>
                      {block.pies}/{day.limits.max} pies
                    </span>
                    {inWindow && (!isToday || block.start >= nowBlock) && (
                      <button
                        type="button"
                        className={`online-toggle${closed ? " closed" : ""}`}
                        aria-pressed={!closed}
                        disabled={readOnly} title={closed ? "Online customers cannot choose this time. Tap to open it." : "Online customers can choose this time. Tap to close it."}
                        onClick={() => toggleBlock(block.start, !closed)}
                      >
                        Online
                      </button>
                    )}
                  </div>
                  {block.orders.map((order) => (
                    <OrderCard key={order.id} order={order} shared={order.kind === "pickup" && sharedNumbers.has(order.time)} fresh={fresh.has(order.id)} busyItems={busyItems} readOnly={readOnly} onStamp={stamp} onOpen={() => { if (!readOnly) setOpenOrder(order.id); }} />
                  ))}
                </section>
              );
            })}
        </div>
      </div>

      {day && <QuickEntry day={day} entries={entries} stale={readOnly} refresh={() => load(true)} />}

      {day && can("manager") && <section className="paper-orders">
        <h1>Mack’s · {formatDay(day.date)} {day.practice && "· PRACTICE"}</h1>
        <p>Open orders as of {formatDay(day.now.date)} at {formatClock(day.now.minutes)} {stale && "· UPDATES STOPPED"}</p>
        <p>{counts.waiting} waiting · {counts.inOven} in oven · Verify names, payments and sides at handoff. Record new calls separately.</p>
        {day.orders.filter(order => order.status === "open").map(order => (
          <article key={order.id}>
            <b>{formatClock(order.time)} · {order.table ?? order.name} {order.table && order.name} · {cardDifference(order) ? "CHECK BALANCE" : order.paid ? "PAID" : formatMoney(order.total)} · □ Handed over</b>
            {order.items.map(line => <div key={line.id}>{line.text} {line.pies > 0 ? ` · ${line.stage === "waiting" ? "□" : "✓"} IN   ${line.stage === "out" ? "✓" : "□"} OUT` : "□ Packed"}</div>)}
          </article>
        ))}
      </section>}

      {openOrder && (
        <OrderDrawer
          readOnly={readOnly}
          orderId={openOrder}
          onClose={() => setOpenOrder(null)}
          onChanged={() => void load(true)}
        />
      )}
    </StaffFrame>
  );
}

function OrderCard({
  order,
  shared,
  fresh,
  readOnly, busyItems, onStamp,
  onOpen,
}: {
  order: BoardOrder;
  /** Another pickup order has the same pickup number. */
  shared: boolean;
  fresh: boolean;
  readOnly: boolean;
  busyItems: Set<string>;
  onStamp: (item: BoardItem, stage: PieStage) => void;
  onOpen: () => void;
}) {
  const finished = orderFinished(order);
  const who = order.kind === "pickup" ? order.name : order.table && order.table !== "counter" ? undefined : (order.name ?? "Walk-in");
  return (
    <article className={`order${finished ? " done" : ""}${fresh ? " fresh" : ""}`}>
      {order.items.map((item) => (
        <div className="row" key={item.id}>
          <span className="text">
            {item.text}
            {item.unsure && <span className="flag">check price</span>}
          </span>
          {item.pies > 0 && (
            <>
              <button
                type="button"
                className={`stamp in${item.stage !== "waiting" ? " on" : ""}`}
                disabled={readOnly || busyItems.has(item.id)}
                aria-busy={busyItems.has(item.id)}
                aria-pressed={item.stage !== "waiting"}
                aria-label={`${item.text}: in the oven`}
                onClick={() => onStamp(item, item.stage === "waiting" ? "in" : item.stage === "in" ? "waiting" : "in")}
              >
                IN
              </button>
              <button
                type="button"
                className={`stamp out${item.stage === "out" ? " on" : ""}`}
                disabled={readOnly || busyItems.has(item.id)}
                aria-busy={busyItems.has(item.id)}
                aria-pressed={item.stage === "out"}
                aria-label={`${item.text}: out of the oven`}
                onClick={() => onStamp(item, item.stage === "out" ? "in" : "out")}
              >
                OUT
              </button>
            </>
          )}
        </div>
      ))}
      <button type="button" disabled={readOnly} className="meta" onClick={onOpen} aria-label={`Open order ${formatTime(order.time)} ${order.name ?? order.table ?? ""}`}>
        <span className="when">{formatTime(order.time)}</span>
        {order.table && order.table !== "counter" && <span className="chip table">{order.table.toUpperCase()}</span>}
        {who && <span className="who">{who}</span>}
        {shared && (
          <span className="chip shared" title="Another order has this pickup number. Ask for the name as well.">
            SHARED, ASK NAME
          </span>
        )}
        {order.source === "online" && <span className="chip ol">OL</span>}
        {order.status === "open" && order.changedAfterStart && <span className="chip check">CHANGED AFTER IN</span>}
        {cardDifference(order) ? <span className="chip check">CHECK BALANCE</span> : order.paid ? <span className="chip paid">PAID</span> : <span className="chip due">{formatMoney(order.total)}</span>}
        {order.toGo && order.kind !== "pickup" && <span className="chip togo">TO GO</span>}
        {order.priceUnsure && <span className="chip check">CHECK PRICE</span>}
        {finished && order.status !== "done" && <span className="chip togo">PIES OUT</span>}
        {order.status === "done" && <span className="chip togo">DONE</span>}
        <span className="more">Open order</span>
      </button>
    </article>
  );
}
