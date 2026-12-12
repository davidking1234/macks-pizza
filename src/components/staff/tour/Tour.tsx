"use client";

/**
 * The hands-on tour of the staff screens, on the practice site only.
 *
 * `TourProvider` sits in the staff gate, around every screen. While a tour
 * is running it draws a card that says what to do and a ring around the real
 * button to do it with, and it watches the screen to see when the person has
 * done it. Nothing is blocked: the whole site keeps working underneath.
 *
 * Where the tour has got to is kept in the browser, so it survives a reload
 * and moving between screens.
 */

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { api, problemMessage } from "@/lib/api";
import { casts, type Cast } from "@/lib/tour-cast";
import { forgetSeen } from "../seen";
import { castsInUse, chapters, everyLeft, putBack, screenNames, setCast, stepTotal, TOUR_DATE, TOUR_MINUTES, type Left, type Step } from "./chapters";
import { isShown, nudgeBoard, press, shown, withText } from "./dom";

interface Place {
  chapter: number;
  step: number;
}

interface Kept {
  place: Place | null;
  /** The chapters finished on this device, by id. */
  finished: string[];
  /** What the tour has changed on the practice site and not yet put back. */
  left: Left[];
  /** The made-up customers this tour follows. */
  cast: Cast | null;
  /** Where a tour that was left had got to, so it can be picked up again. */
  paused: Place | null;
  /** One chapter was started on its own from the Tour screen: the tour stops at the end of each chapter and asks. */
  solo: boolean;
}

/** How a tour came to an end: the last chapter, or (taken a chapter at a time) the end of one chapter. */
type Ended = { kind: "whole" | "part" } | { kind: "chapter"; chapter: number; next: number };

export interface TourControls {
  /** False on the real site: there is no tour there. */
  available: boolean;
  place: Place | null;
  finished: string[];
  /** Where a tour that was left had got to. */
  paused: Place | null;
  /**
   * Starts at a chapter. The first chapter begins a fresh pretend night, unless
   * someone else is in the middle of a tour: then it joins their evening with
   * customers of its own.
   */
  start: (chapter?: number, fresh?: boolean, solo?: boolean) => Promise<void>;
  /** Leaves the tour, remembering the place. */
  stop: () => void;
  /** Picks a left tour up where it was. */
  resume: () => Promise<void>;
  /** Starts a busy Friday with no tour, and says what it is. */
  busyFriday: () => Promise<void>;
}

const KEY = "macks.tour";
const none: TourControls = {
  available: false,
  place: null,
  finished: [],
  paused: null,
  start: async () => {},
  stop: () => {},
  resume: async () => {},
  busyFriday: async () => {},
};
const nothingKept: Kept = { place: null, finished: [], left: [], cast: null, paused: null, solo: false };
/** A pretend evening set up longer ago than this is taken to be left over, not in use. */
const IN_USE_MINUTES = 120;
const TourContext = createContext<TourControls>(none);

export function useTour(): TourControls {
  return useContext(TourContext);
}

function readKept(): Kept {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Kept | null;
    const real = (place: Place | null | undefined) => (place && chapters[place.chapter]?.steps[place.step] ? { chapter: place.chapter, step: place.step } : null);
    return {
      place: real(kept?.place),
      paused: real(kept?.paused),
      cast: casts.find((one) => one.phone === kept?.cast?.phone) ?? null,
      finished: Array.isArray(kept?.finished) ? kept.finished.filter((id) => typeof id === "string") : [],
      left: Array.isArray(kept?.left) ? everyLeft.filter((what) => kept.left.includes(what)) : [],
      solo: kept?.solo === true,
    };
  } catch {
    return nothingKept;
  }
}

const stepAt = (place: Place): Step => chapters[place.chapter].steps[place.step];
/** The step after this one, or before it, leaving out any that do not apply here (a view a phone has no room for). */
function neighbor(place: Place, by: 1 | -1): Place | null {
  let to: Place | null = place;
  do {
    if (by === 1) {
      if (to.step + 1 < chapters[to.chapter].steps.length) to = { chapter: to.chapter, step: to.step + 1 };
      else to = to.chapter + 1 < chapters.length ? { chapter: to.chapter + 1, step: 0 } : null;
    } else if (to.step > 0) to = { chapter: to.chapter, step: to.step - 1 };
    else to = to.chapter > 0 ? { chapter: to.chapter - 1, step: chapters[to.chapter - 1].steps.length - 1 } : null;
  } while (to && stepAt(to).when?.() === false);
  return to;
}
/** A step that changes something and puts it back itself counts as changed from the moment it comes up, in case the browser is closed halfway. */
function entering(left: Left[], place: Place): Left[] {
  const tidy = stepAt(place).tidy;
  return tidy && !left.includes(tidy) ? [...left, tidy] : left;
}

/** Puts back, quietly, what the tour changed. A failure is not worth stopping anyone for: it is a practice site. */
function putBackAll(left: Left[]): void {
  for (const what of left) void putBack(what).catch(() => {});
}

interface PracticeLook {
  sim: unknown;
  nightAgeMinutes?: number | null;
  now: { date: string; pretend: boolean; running: boolean };
}

/** Sets the practice site to the tour's pretend Friday: a steady evening, with the clock stopped so nothing moves by itself. */
async function startTourNight(): Promise<void> {
  await api("/api/practice", { action: "start", scenario: "steady", date: TOUR_DATE, minutes: TOUR_MINUTES, speed: 1, autoOrders: false, autoKitchen: false });
  await api("/api/practice", { action: "clock", running: false });
  forgetSeen();
  nudgeBoard();
}

/** A busy pretend Friday where orders keep arriving by themselves and the person is the kitchen. */
export async function startBusyFriday(): Promise<void> {
  await api("/api/practice", { action: "start", scenario: "busy", date: TOUR_DATE, minutes: TOUR_MINUTES, speed: 1, autoOrders: true, autoKitchen: false });
  forgetSeen();
  nudgeBoard();
}

/** Whether the practice site is already on a stopped pretend evening the tour can carry on with, and how long ago it was set up. */
async function tourNight(): Promise<{ on: boolean; age: number }> {
  const look = await api<PracticeLook>("/api/practice");
  return { on: look.now.pretend && !look.now.running && look.now.date === TOUR_DATE, age: look.nightAgeMinutes ?? 0 };
}

export function TourProvider({ practice, hold = false, children }: { practice: boolean; hold?: boolean; children: ReactNode }) {
  // The staff screens are only ever drawn in the browser, after the sign-in check, so this can be read at once.
  const [kept, setKept] = useState<Kept>(() => {
    const found = practice ? readKept() : nothingKept;
    setCast(found.cast);
    return found;
  });
  const [ended, setEnded] = useState<Ended | null>(null);
  const [rush, setRush] = useState(false);

  const keep = useCallback((next: Kept) => {
    setCast(next.cast);
    setKept(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // A browser that will not keep it still runs the tour until the page is closed.
    }
  }, []);

  const start = useCallback(
    async (chapter = 0, fresh = false, solo = false) => {
      const before = readKept();
      // A tour abandoned earlier (the browser was closed) may have left something changed.
      for (const what of before.left) await putBack(what).catch(() => {});
      // The tour shows every screen, so it is taken as an admin even by someone trying the employee's view.
      await putBack("employee").catch(() => {});

      const night = await tourNight().catch(() => ({ on: false, age: 0 }));
      const again = fresh || chapter === 0;
      let cast = before.cast;
      if (!night.on) {
        await startTourNight();
        cast = casts[0];
      } else {
        // Everyone shares one practice site. If somebody else's tour is under way on this evening, clearing it
        // would pull their orders from under them: join it instead, with customers nobody is using.
        const used = await castsInUse().catch(() => [] as Cast[]);
        const others = night.age < IN_USE_MINUTES && used.some((one) => one.phone !== before.cast?.phone);
        const free = casts.find((one) => !used.includes(one));
        if ((again && !others) || ((again || !cast) && !free)) {
          await startTourNight();
          cast = casts[0];
        } else if (again || !cast) cast = free!;
      }
      setEnded(null);
      setRush(false);
      const place = { chapter, step: 0 };
      keep({ place, finished: before.finished, left: entering([], place), cast, paused: null, solo });
    },
    [keep],
  );

  const stop = useCallback(() => {
    const now = readKept();
    setEnded(null);
    keep({ ...now, place: null, left: [], paused: now.place ?? now.paused });
    putBackAll(now.left);
  }, [keep]);

  const resume = useCallback(async () => {
    const now = readKept();
    const place = now.place ?? now.paused;
    if (!place) return;
    // The evening may have been cleared away since. Each step makes the orders it needs again.
    if (!(await tourNight().catch(() => ({ on: true }))).on) await startTourNight();
    setEnded(null);
    setRush(false);
    keep({ ...now, place, paused: null, left: entering(now.left, place) });
  }, [keep]);

  const busyFriday = useCallback(async () => {
    await startBusyFriday();
    setRush(true);
    // The board may be showing some other part of the evening: bring it to the block the clock is in.
    window.setTimeout(() => press(shown(".board-controls .jump")), 1500);
  }, []);

  const move = useCallback(
    (by: 1 | -1, did = false) => {
      const now = readKept();
      const place = now.place;
      if (!place) return;
      const chapter = chapters[place.chapter];
      const step = stepAt(place);
      let left = now.left;
      if (step.tidy) {
        // Left halfway through (tapped once, not twice): the tour finishes the job.
        if (!did) putBackAll([step.tidy]);
        left = left.filter((what) => what !== step.tidy);
      }
      const to = neighbor(place, by);
      // An order's panel left open on a screen the tour is leaving would still be open when the person comes back to it.
      if (to && stepAt(to).path !== step.path) press(withText(".drawer .btn", "Close"));
      if (by === -1) {
        if (to) keep({ ...now, left: entering(left, to), place: to });
        return;
      }
      if (did && step.leaves && !left.includes(step.leaves)) left = [...left, step.leaves];
      if (step.restores && left.includes(step.restores)) {
        // The step that puts it back was passed by: the tour does it instead.
        if (!did) putBackAll([step.restores]);
        left = left.filter((what) => what !== step.restores);
      }
      if (to && to.chapter === place.chapter) return keep({ ...now, left: entering(left, to), place: to });
      const finished = now.finished.includes(chapter.id) ? now.finished : [...now.finished, chapter.id];
      if (to && !now.solo) return keep({ ...now, place: to, finished, left: entering(left, to) });
      // The end of the tour, or of a chapter taken on its own.
      keep({ ...now, place: null, paused: to, finished, left: [] });
      putBackAll(left);
      setEnded(to ? { kind: "chapter", chapter: place.chapter, next: to.chapter } : { kind: finished.length >= chapters.length ? "whole" : "part" });
    },
    [keep],
  );

  const controls = useMemo<TourControls>(
    () => (practice ? { available: true, place: kept.place, finished: kept.finished, paused: kept.paused, start, stop, resume, busyFriday } : none),
    [practice, kept, start, stop, resume, busyFriday],
  );

  return (
    <TourContext.Provider value={controls}>
      {children}
      {practice && kept.place && !hold && <Coach key={`${kept.place.chapter}-${kept.place.step}`} place={kept.place} move={move} stop={stop} />}
      {practice && ended && <Finished ended={ended} onRush={busyFriday} onNext={resume} onClose={() => setEnded(null)} />}
      {practice && rush && !kept.place && !ended && <RushNote onClose={() => setRush(false)} />}
    </TourContext.Provider>
  );
}

/** How long a step waits for the thing it points at before showing itself without it. */
const GIVE_UP_MS = 2500;
/** How long after "Do it for me" the tour waits to see the step done before moving on regardless. */
const DONE_FOR_YOU_MS = 3000;
/** How long a step waits for its screen to be ready (`ready`) before going ahead anyway. */
const READY_MS = 10_000;
/** How long a step waits to arrive on its own screen, after sending the person there, before saying where it is. */
const TRAVEL_MS = 4000;
/** How long the tick stays on show before the next step. */
const CELEBRATE_MS = 900;

type Stage = "going" | "waiting" | "showing" | "done";

function Coach({ place, move, stop }: { place: Place; move: (by: 1 | -1, did?: boolean) => void; stop: () => void }) {
  const chapter = chapters[place.chapter];
  const step: Step = chapter.steps[place.step];
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("waiting");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  /** What changes while a step is on show, kept out of React so the frame loop can use it. */
  const run = useRef({
    since: 0,
    noted: undefined as unknown,
    pointed: false,
    lostAt: 0,
    reveals: 0,
    tidied: false,
    navShown: false,
    setUp: false,
    settingUp: false,
    stage: "" as Stage | "",
    last: null as HTMLElement | null,
    away: false,
    arrived: false,
    slid: null as HTMLElement | null,
    half: false,
    lostShown: false,
  });
  /** The first half of a two-part step is done: the card says what comes next. */
  const [half, setHalf] = useState(false);

  // A step on another screen takes the person there. Nobody is asked to find the screen themselves.
  useEffect(() => {
    if (window.location.pathname !== step.path) router.push(step.path);
  }, [step, router]);
  /** What the step points at was closed by the person: the card offers to open it again. */
  const [lost, setLost] = useState(false);
  /** True when the thing asked for had been done before the step came up (a step gone back to, or a tour picked up again). */
  const [already, setAlready] = useState(false);

  const before = stepNumber(place);

  // One loop draws the ring and the card where they belong and watches for the step being done.
  useEffect(() => {
    let frame = 0;
    let alive = true;
    const state = run.current;
    state.since = performance.now();
    const show = (next: Stage) => {
      if (state.stage === next || state.stage === "done") return;
      state.stage = next;
      setStage(next);
    };
    let watching = true;

    const tick = () => {
      if (!alive) return;
      frame = requestAnimationFrame(tick);
      const onScreen = window.location.pathname === step.path;
      let pointAt: HTMLElement | null = null;

      if (!onScreen) {
        // On the way there. Only someone who has wandered off to another screen is told where the step is.
        if (!state.arrived && performance.now() - state.since < TRAVEL_MS) return;
        show("going");
        state.away = true;
        pointAt = shown(`.staff .nav a[href="${step.path}"]`);
        if (pointAt && !state.navShown) {
          // On a narrow screen the row of screens scrolls sideways, and the one wanted may be off the edge.
          state.navShown = true;
          pointAt.scrollIntoView({ block: "nearest", inline: "center" });
        }
      } else {
        state.arrived = true;
        if (state.away) {
          // Back from another screen: the step begins again, as if it had just come up.
          Object.assign(state, { away: false, slid: null, pointed: false, setUp: false, settingUp: false, tidied: false, lostAt: 0, reveals: 0, last: null, navShown: false, since: performance.now() });
          watching = true;
          setAlready(false);
        }
        if (!state.setUp) {
          // Get the practice night ready first (an order an earlier, skipped step would have made).
          if (!state.settingUp) {
            state.settingUp = true;
            Promise.resolve(step.setup?.())
              .catch((error) => setProblem(problemMessage(error)))
              .finally(() => {
                state.setUp = true;
                state.since = performance.now();
              });
          }
        } else {
          if (!state.tidied) {
            // An order's panel left open from earlier would sit on top of what this step points at.
            state.tidied = true;
            if (!step.panel && !step.reveal) press(withText(".drawer .btn", "Close"));
          }
          if (!state.pointed) show("waiting");
          const found = step.target?.() ?? null;
          pointAt = isShown(found) ? found : null;
          const time = performance.now();
          const waited = time - state.since;
          if (pointAt || !step.target) state.lostAt = 0;
          else if (!state.lostAt) state.lostAt = time;
          // What the step points at is not there. The first time (it was never opened, or the page was loaded again)
          // the tour brings it up. After that the person closed it themselves, so the card offers a button instead
          // of opening it over and over.
          let offer = false;
          if (step.reveal && state.lostAt && time - state.lostAt > 700) {
            const finished = state.stage === "done" || Boolean(step.done?.(state.pointed ? state.noted : undefined));
            if (!finished && state.reveals < 1) {
              state.lostAt = time;
              state.reveals++;
              step.reveal();
            } else offer = !finished && time - state.lostAt > 1500;
          }
          if (offer !== state.lostShown) {
            state.lostShown = offer;
            setLost(offer);
          }
          const ready = (!step.ready || step.ready() || waited > READY_MS) && (!step.target || pointAt !== null || waited > GIVE_UP_MS);
          if (ready && !state.pointed) {
            state.pointed = true;
            state.noted = step.note?.();
            if (step.done?.(state.noted)) {
              // Nothing left to do here: say so and wait for Next, so going back does not bounce forward again.
              watching = false;
              setAlready(true);
            }
            show("showing");
          } else if (state.pointed && watching && step.done?.(state.noted)) show("done");
          const halfway = state.pointed && watching && Boolean(step.half?.());
          if (halfway !== state.half) {
            state.half = halfway;
            setHalf(halfway);
          }
          // Bring what is pointed at into view once, each time it is a different thing: an order that
          // arrives a moment late, or moves to another block, would otherwise take the card off the screen with it.
          if (state.pointed && pointAt && pointAt !== state.last) {
            state.last = pointAt;
            pointAt.scrollIntoView({ block: "center", inline: "nearest" });
          }
        }
      }
      const box = draw(card.current, ring.current, pointAt, onScreen ? (step.avoid?.() ?? null) : null);
      // On a small screen the card can only go over what it points at. Slide the screen along, once, so the thing sits just above the card.
      if (box && pointAt && state.pointed && state.slid !== pointAt) {
        const at = pointAt.getBoundingClientRect();
        const under = at.bottom > box.y && at.top < box.y + box.h && at.right > box.x && at.left < box.x + box.w;
        if (under && box.y > at.top) {
          state.slid = pointAt;
          scroller(pointAt).scrollBy({ top: at.bottom - (box.y - 12) });
        }
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [step]);

  // A moment to see the tick, then on to the next step.
  useEffect(() => {
    if (stage !== "done") return;
    const timer = window.setTimeout(() => move(1, true), CELEBRATE_MS);
    return () => window.clearTimeout(timer);
  }, [stage, move]);

  // Doing it for the person normally finishes the step, and the tour moves on by itself. If the screen
  // would not take it (the thing asked for is not there), move on all the same, so nobody is left stuck.
  const giveUp = useRef(0);
  useEffect(() => () => window.clearTimeout(giveUp.current), []);

  async function doIt() {
    setBusy(true);
    setProblem("");
    try {
      if (step.auto) await step.auto();
      else press(step.target?.() ?? null);
      window.clearTimeout(giveUp.current);
      giveUp.current = window.setTimeout(() => {
        if (run.current.stage !== "done") move(1);
      }, DONE_FOR_YOU_MS);
    } catch (error) {
      setProblem(problemMessage(error));
      setBusy(false);
    }
  }

  const going = stage === "going";
  const screen = screenNames[step.path] ?? "that screen";
  return (
    <>
      <div className="tour-ring" ref={ring} aria-hidden="true" />
      <div className={`tour-card${stage === "done" ? " done" : ""}`} ref={card} role="dialog" aria-label="Tour" data-stage={stage}>
        <div className="tour-top">
          <span className="tour-chapter">
            {place.chapter + 1}. {chapter.title}
          </span>
        </div>
        <div className="tour-bar" role="progressbar" aria-label="How far through the tour" aria-valuemin={0} aria-valuemax={stepTotal} aria-valuenow={before}>
          <span style={{ width: `${Math.round((before / stepTotal) * 100)}%` }} />
        </div>
        <div className="tour-body" aria-live="polite">
          {going ? (
            <>
              <h2>{step.title}</h2>
              <p>
                This step is on the <b>{screen}</b> screen.
              </p>
            </>
          ) : (
            <>
              <h2>
                {(stage === "done" || already) && (
                  <span className="tour-tick" aria-hidden="true">
                    ✓{" "}
                  </span>
                )}
                {step.title}
              </h2>
              {step.body}
              {half && step.halfText && !already && stage !== "done" && (
                <p className="tour-half" role="status">
                  <span aria-hidden="true">✓ </span>
                  {step.halfText}
                </p>
              )}
              {already && <p className="tour-already">This one is already done. Tap Next.</p>}
              {lost && !already && stage !== "done" && (
                <p className="tour-already">
                  This step needs the order open.{" "}
                  <button type="button" className="btn" onClick={() => step.reveal?.()}>
                    Open it again
                  </button>
                </p>
              )}
            </>
          )}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className="tour-actions">
          {(place.chapter > 0 || place.step > 0) && (
            <button type="button" className="btn" onClick={() => move(-1)}>
              Back
            </button>
          )}
          <span className="tour-count" aria-label={`Step ${before + 1} of ${stepTotal}`}>
            {before + 1} of {stepTotal}
          </span>
          {going ? (
            <button type="button" className="btn primary" onClick={() => router.push(step.path)}>
              Go to {screen}
            </button>
          ) : step.done && !already ? (
            // One way forward on a step that asks for something: the tour does it. The person can always do it themselves instead.
            step.auto || step.target ? (
              <button type="button" className="btn" disabled={busy || stage === "done"} onClick={() => void doIt()}>
                {step.autoLabel ?? "Do it for me"}
              </button>
            ) : (
              <button type="button" className="btn" disabled={stage === "done"} onClick={() => move(1)}>
                {before + 1 === stepTotal ? "Finish the tour" : "Skip this step"}
              </button>
            )
          ) : (
            <button type="button" className="btn primary" onClick={() => move(1)}>
              {before + 1 === stepTotal ? "Finish" : "Next"}
            </button>
          )}
        </div>
        {/* Last, so that someone using the keyboard reaches the step's own buttons first. It is drawn in the top corner. */}
        <button type="button" className="tour-x" onClick={stop}>
          Leave the tour
        </button>
      </div>
    </>
  );
}

/** How many steps come before this one, over the whole tour. */
function stepNumber(place: Place): number {
  let total = place.step;
  for (let index = 0; index < place.chapter; index++) total += chapters[index].steps.length;
  return total;
}

/** How much of one box lies over another, in square pixels. */
function overlap(x: number, y: number, w: number, h: number, rect: DOMRect | null): number {
  if (!rect) return 0;
  return Math.max(0, Math.min(x + w, rect.right) - Math.max(x, rect.left)) * Math.max(0, Math.min(y + h, rect.bottom) - Math.max(y, rect.top));
}

/**
 * Puts the ring round what is pointed at, and the card beside it where there is room.
 * With `avoid` the card keeps clear of that bigger thing instead (the whole order, not just one button on it).
 */
function draw(card: HTMLDivElement | null, ring: HTMLDivElement | null, pointAt: HTMLElement | null, avoid: HTMLElement | null = null): { x: number; y: number; w: number; h: number } | null {
  if (!card || !ring) return null;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const rect = pointAt?.getBoundingClientRect() ?? null;

  if (rect) {
    const pad = 5;
    ring.style.opacity = "1";
    ring.style.transform = `translate(${Math.round(rect.left - pad)}px, ${Math.round(rect.top - pad)}px)`;
    ring.style.width = `${Math.round(rect.width + pad * 2)}px`;
    ring.style.height = `${Math.round(rect.height + pad * 2)}px`;
  } else {
    ring.style.opacity = "0";
  }

  const w = card.offsetWidth;
  const h = card.offsetHeight;
  const gap = 14;
  const edge = 8;
  // The card stays below the row of screens when there is room, so that row can always be tapped.
  const nav = shown(".staff .nav")?.getBoundingClientRect() ?? null;
  const roof = nav && nav.bottom > 0 && nav.bottom + 6 + h <= height - edge ? nav.bottom + 6 : edge;
  const fitX = (x: number) => Math.min(Math.max(edge, x), Math.max(edge, width - w - edge));
  const fitY = (y: number) => Math.min(Math.max(roof, y), Math.max(roof, height - h - edge));
  let x: number;
  let y: number;
  // Something scrolled right off the screen is treated as not there, so the card never follows it out of sight.
  const inView = rect !== null && rect.bottom > 0 && rect.top < height && rect.right > 0 && rect.left < width;
  if (!rect || !inView) {
    x = (width - w) / 2;
    y = fitY(height * 0.3);
  } else {
    const clear = (isShown(avoid) ? avoid.getBoundingClientRect() : null) ?? rect;
    const centered = fitX(rect.left + rect.width / 2 - w / 2);
    if (clear.bottom + gap + h <= height - edge) [x, y] = [centered, clear.bottom + gap];
    else if (clear.top - gap - h >= roof) [x, y] = [centered, clear.top - gap - h];
    else if (clear.right + gap + w <= width - edge) [x, y] = [clear.right + gap, fitY(rect.top)];
    else if (clear.left - gap - w >= edge) [x, y] = [clear.left - gap - w, fitY(rect.top)];
    else {
      // No room beside it: the corner of the screen that covers least of it, and above all not the thing pointed at.
      const corners: [number, number][] = [
        [width - w - edge, height - h - edge],
        [edge, height - h - edge],
        [width - w - edge, roof],
        [edge, roof],
      ];
      const cost = ([cx, cy]: [number, number]) => overlap(cx, cy, w, h, clear) + 20 * overlap(cx, cy, w, h, rect);
      [x, y] = corners.reduce((best, corner) => (cost(corner) < cost(best) ? corner : best));
    }
  }
  card.style.transform = `translate(${Math.round(fitX(x))}px, ${Math.round(fitY(y))}px)`;
  card.style.visibility = "visible";
  return { x: fitX(x), y: fitY(y), w, h };
}

/** The part of the screen that scrolls when this element is brought into view. */
function scroller(element: HTMLElement): { scrollBy: (how: { top: number }) => void } {
  for (let up = element.parentElement; up; up = up.parentElement) {
    const flow = getComputedStyle(up).overflowY;
    if ((flow === "auto" || flow === "scroll") && up.scrollHeight > up.clientHeight) return up;
  }
  return window;
}

/**
 * For a box that sits over the whole screen: puts the keyboard on its first
 * button, keeps Tab inside it and returns focus to the opener on close.
 */
export function useDialogFocus(box: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const opener = document.activeElement;
    // Include editable fields in the order drawer. A radio group is one stop.
    const controls = () => [...element.querySelectorAll<HTMLElement>(
      ":is(button, a[href], textarea, select, input:not([type=radio], [type=hidden]), input:checked):not(:disabled)",
    )];
    controls()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const all = controls();
      if (all.length === 0) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at === all.length - 1 || at < 0 ? 0 : at + 1;
      event.preventDefault();
      all[next].focus();
    };
    element.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [box]);
}

function Finished({ ended, onRush, onNext, onClose }: { ended: Ended; onRush: () => Promise<void>; onNext: () => Promise<void>; onClose: () => void }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useDialogFocus(box);

  async function run(what: () => Promise<void>, then?: () => void) {
    setBusy(true);
    try {
      await what();
      then?.();
    } catch (error) {
      setProblem(problemMessage(error));
      setBusy(false);
    }
  }

  // A chapter taken on its own: go on to the next, or stop.
  if (ended.kind === "chapter") {
    return (
      <div className="tour-scrim">
        <div className="tour-welcome card" role="dialog" aria-modal="true" aria-label="The chapter is finished" ref={box}>
          <h1>That&apos;s the end of chapter {ended.chapter + 1}</h1>
          <p>
            <b>{chapters[ended.chapter].title}</b> is done. Go on to the next chapter, or stop here and come back any time from <b>Tour</b>. On small screens, open <b>Menu</b> first.
          </p>
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          <div className="actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => void run(onNext)}>
              Go on to chapter {ended.next + 1}: {chapters[ended.next].title}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              Stop here
            </button>
          </div>
        </div>
      </div>
    );
  }

  const whole = ended.kind === "whole";
  return (
    <div className="tour-scrim">
      <div className="tour-welcome card" role="dialog" aria-modal="true" aria-label="The tour is finished" ref={box}>
        <h1>{whole ? "That\u2019s the whole tour!" : "You\u2019ve reached the end of the tour"}</h1>
        {whole ? (
          <p>
            You&apos;ve taken a phone order, changed it, baked it, handed it over, slowed the website down and changed the settings. That&apos;s the
            whole job.
          </p>
        ) : (
          <p>
            That was the last chapter. The ones you haven&apos;t done yet are on the <b>Tour</b> screen. On small screens, open <b>Menu</b> first.
          </p>
        )}
        <p>
          Want to feel a real rush? Start a busy Friday night: orders keep arriving by themselves and you&apos;re the kitchen. Or keep exploring the
          quiet evening you have now.
        </p>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() =>
              void run(onRush, () => {
                router.push("/staff");
                onClose();
              })
            }
          >
            {busy ? "Starting…" : "Start a busy Friday night"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Keep exploring
          </button>
        </div>
        <p className="help">
          The tour and the shorthand list are always on the <b>Tour</b> screen. On small screens, open <b>Menu</b> first.
        </p>
      </div>
    </div>
  );
}

/** A few words for someone who has just started a busy Friday, which otherwise arrives with no explanation. */
function RushNote({ onClose }: { onClose: () => void }) {
  return (
    <div className="tour-note" role="status" aria-label="A busy Friday is running">
      <h2>A busy Friday is running</h2>
      <p>
        It&apos;s 6:15 on a pretend Friday and orders keep arriving by themselves. You&apos;re the kitchen: tap <b>IN</b> when a pie goes in the oven and{" "}
        <b>OUT</b> when it comes out.
      </p>
      <p>
        To stop it or clear it, go to <b>Practice night</b>. On small screens, open <b>Menu</b> first.
      </p>
      <button type="button" className="btn primary" onClick={onClose}>
        Got it
      </button>
    </div>
  );
}
