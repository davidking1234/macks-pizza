"use client";

/**
 * The live order board: the day as a list of five-minute blocks, like the
 * Google Doc it replaces. Every device showing it asks the server for news
 * every few seconds, so a stamp on one tablet shows up on the others.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, problemMessage } from "@/lib/api";
import { blockOf, boardBlocks, boardCounts, orderFinished, type BoardDay, type BoardItem, type BoardOrder } from "@/lib/board";
import type { PieStage } from "@/lib/order";
import { formatTime } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { entryLines, parseOrder } from "@/lib/shorthand";
import { addDays, formatClock, formatDay } from "@/lib/time";
import OrderDrawer from "./OrderDrawer";
import { keepSeen, lastSeen } from "./seen";
import { StaffFrame, useStaff } from "./StaffGate";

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
  const { reload } = useStaff();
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
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [entryProblem, setEntryProblem] = useState("");

  const dayRef = useRef<BoardDay | null>(day);
  const known = useRef<Set<string> | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const scrolled = useRef<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      const current = dayRef.current;
      const params = new URLSearchParams();
      if (date) params.set("date", date);
      if (!force && current && (!date || current.date === date)) params.set("v", String(current.version));
      try {
        const data = await api<BoardDay | { same: true; now: BoardDay["now"] }>(`/api/staff/board?${params}`);
        setProblem("");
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
        const status = (error as { status?: number }).status;
        if (status === 401) reload();
        else setProblem(problemMessage(error));
      }
    },
    [date, reload],
  );

  useEffect(() => {
    known.current = null;
    const first = window.setTimeout(() => void load(true), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    const wake = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [load]);

  useEffect(() => {
    if (day && day.date === day.now.date) keepSeen("board", day);
  }, [day]);

  const blocks = useMemo(() => (day ? boardBlocks(day, { hideDone }) : []), [day, hideDone]);
  const counts = useMemo(() => (day ? boardCounts(day) : { waiting: 0, inOven: 0, out: 0 }), [day]);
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

  /** Shows a change at once, then tells the server. */
  async function stamp(item: BoardItem, stage: PieStage) {
    const current = dayRef.current;
    if (current) {
      const next = {
        ...current,
        orders: current.orders.map((order) => ({
          ...order,
          items: order.items.map((entry) => (entry.id === item.id ? { ...entry, stage } : entry)),
        })),
      };
      dayRef.current = next;
      setDay(next);
    }
    try {
      await api(`/api/staff/items/${item.id}`, { stage });
    } catch (error) {
      setProblem(problemMessage(error));
    }
    void load(true);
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

  const preview = useMemo(() => {
    if (text.trim() === "") return null;
    return parseOrder(entryLines(text));
  }, [text]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!day || !preview || preview.items.length === 0) return;
    setAdding(true);
    setEntryProblem("");
    try {
      await api("/api/staff/orders", { text, date: day.date });
      setText("");
      await load(true);
    } catch (error) {
      setEntryProblem(problemMessage(error));
    } finally {
      setAdding(false);
    }
  }

  const remaining = day?.window
    ? Array.from({ length: (day.window.lastBlock - day.window.firstBlock) / 5 + 1 }, (_, index) => day.window!.firstBlock + index * 5).filter(
        (block) => !isToday || block >= nowBlock,
      )
    : [];
  const allPaused = remaining.length > 0 && remaining.every((block) => day!.closedBlocks.includes(block));

  return (
    <StaffFrame
      bar={
        day && (
          <>
            <span className="clock" title={day.now.pretend ? "Practice time" : undefined}>
              {formatClock(day.now.minutes)}
            </span>
            <div className="stats" aria-label="Pies today">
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
      <div className="daybar">
        {day && (
          <>
            <button type="button" aria-label="Day before" onClick={() => setDate(addDays(day.date, -1))}>
              ‹
            </button>
            <span className="day">{isToday ? `Today, ${formatDay(day.date)}` : formatDay(day.date)}</span>
            <button type="button" aria-label="Day after" onClick={() => setDate(addDays(day.date, 1))}>
              ›
            </button>
            {!isToday && (
              <button type="button" onClick={() => setDate(null)}>
                Back to today
              </button>
            )}
          </>
        )}
        <span style={{ flex: 1 }} />
        {isToday && (
          <button type="button" onClick={jumpToNow}>
            Jump to now
          </button>
        )}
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
        {day?.window && remaining.length > 0 && (
          <button type="button" className={allPaused ? "btn danger" : undefined} onClick={() => pauseOnline(!allPaused)}>
            {allPaused ? "Online orders paused: turn back on" : "Pause online orders"}
          </button>
        )}
      </div>

      {problem && (
        <div className="notice bad" role="alert">
          {problem} The board will keep trying.
        </div>
      )}
      {day && !day.window && <div className="notice">The restaurant is closed on this day, so online ordering is off. Staff can still add orders.</div>}
      {day && day.window && !day.onlineOrdering && <div className="notice">Online ordering is switched off in Settings.</div>}

      <div className={`board ${layout}`} ref={boardRef}>
        <div className="sheet">
          {!day && <p className="empty-day">Loading the board…</p>}
          {day && blocks.length === 0 && <p className="empty-day">No orders on this day.</p>}
          {day &&
            blocks.map((block) => {
              const closed = day.closedBlocks.includes(block.start);
              const inWindow = day.window !== null && block.start >= day.window.firstBlock && block.start <= day.window.lastBlock;
              // Pickup numbers held by more than one order: the counter asks those customers for their name too.
              const seen = new Set<number>();
              const sharedNumbers = new Set<number>();
              for (const order of block.orders) {
                if (order.kind !== "pickup") continue;
                if (seen.has(order.time)) sharedNumbers.add(order.time);
                seen.add(order.time);
              }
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
                        title={closed ? "Online customers cannot choose this time. Tap to open it." : "Online customers can choose this time. Tap to close it."}
                        onClick={() => toggleBlock(block.start, !closed)}
                      >
                        Online
                      </button>
                    )}
                  </div>
                  {block.orders.map((order) => (
                    <OrderCard key={order.id} order={order} shared={order.kind === "pickup" && sharedNumbers.has(order.time)} fresh={fresh.has(order.id)} onStamp={stamp} onOpen={() => setOpenOrder(order.id)} />
                  ))}
                </section>
              );
            })}
        </div>
      </div>

      <form className="entry" onSubmit={add} autoComplete="off">
        <div className="entry-row">
          <input
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label="Type an order in shorthand"
            placeholder="Type an order:  P ½ pep 643 Jones   or   Mp ga b2   (use  /  between pies)"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="submit" disabled={adding || !preview || preview.items.length === 0}>
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
        <div className="preview" aria-live="polite">
          {entryProblem ? (
            <span className="warn">{entryProblem}</span>
          ) : preview && preview.items.length > 0 ? (
            <>
              <b>
                {preview.table ? `Table ${preview.table.toUpperCase()}` : preview.time !== undefined ? `Pickup ${formatTime(preview.time)}` : "Walk-in, 10 minutes from now"}
                {preview.name ? `, ${preview.name}` : ""}
              </b>
              {" · "}
              {preview.items.length} {preview.items.length === 1 ? "item" : "items"} · <b>{formatMoney(preview.amountTyped ?? preview.price.amount)}</b>
              {preview.paid && " · paid"}
              {preview.price.unsure && preview.amountTyped === undefined && <span className="warn"> · check the price</span>}
            </>
          ) : preview ? (
            <span className="warn">Nothing to add yet. Start with P, Mp, Gf, Salad…</span>
          ) : (
            <>
              Try: <b>P 1/2 pep / P ws 650 Kelly</b> &nbsp;·&nbsp; <b>Mp tc wd c3</b> &nbsp;·&nbsp; <b>Gf pep lt chz</b>
            </>
          )}
        </div>
      </form>

      {openOrder && (
        <OrderDrawer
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
  onStamp,
  onOpen,
}: {
  order: BoardOrder;
  /** Another pickup order has the same pickup number. */
  shared: boolean;
  fresh: boolean;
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
                aria-pressed={item.stage !== "waiting"}
                aria-label={`${item.text}: in the oven`}
                onClick={() => onStamp(item, item.stage === "waiting" ? "in" : item.stage === "in" ? "waiting" : "in")}
              >
                IN
              </button>
              <button
                type="button"
                className={`stamp out${item.stage === "out" ? " on" : ""}`}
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
      <button type="button" className="meta" onClick={onOpen} aria-label={`Open order ${formatTime(order.time)} ${order.name ?? order.table ?? ""}`}>
        <span className="when">{formatTime(order.time)}</span>
        {order.table && order.table !== "counter" && <span className="chip table">{order.table.toUpperCase()}</span>}
        {who && <span className="who">{who}</span>}
        {shared && (
          <span className="chip shared" title="Another order has this pickup number. Ask for the name as well.">
            SHARED, ASK NAME
          </span>
        )}
        {order.source === "online" && <span className="chip ol">OL</span>}
        {order.paid ? <span className="chip paid">PAID</span> : <span className="chip due">{formatMoney(order.total)}</span>}
        {order.toGo && order.kind !== "pickup" && <span className="chip togo">TO GO</span>}
        {order.priceUnsure && <span className="chip check">CHECK PRICE</span>}
        {order.status === "done" && <span className="chip togo">DONE</span>}
        <span className="more">Edit order</span>
      </button>
    </article>
  );
}
