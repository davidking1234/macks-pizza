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

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, problemMessage } from "@/lib/api";
import { forgetSeen } from "../seen";
import { chapters, everyLeft, putBack, screenNames, stepTotal, TOUR_DATE, TOUR_MINUTES, type Left, type Step } from "./chapters";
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
}

export interface TourControls {
  /** False on the real site: there is no tour there. */
  available: boolean;
  place: Place | null;
  finished: string[];
  /** Starts at a chapter. The first chapter always begins a fresh pretend night. */
  start: (chapter?: number, fresh?: boolean) => Promise<void>;
  stop: () => void;
}

const KEY = "macks.tour";
const none: TourControls = { available: false, place: null, finished: [], start: async () => {}, stop: () => {} };
const TourContext = createContext<TourControls>(none);

export function useTour(): TourControls {
  return useContext(TourContext);
}

function readKept(): Kept {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Kept | null;
    const place = kept?.place && chapters[kept.place.chapter]?.steps[kept.place.step] ? kept.place : null;
    return {
      place,
      finished: Array.isArray(kept?.finished) ? kept.finished.filter((id) => typeof id === "string") : [],
      left: Array.isArray(kept?.left) ? everyLeft.filter((what) => kept.left.includes(what)) : [],
    };
  } catch {
    return { place: null, finished: [], left: [] };
  }
}

/** Puts back, quietly, what the tour changed. A failure is not worth stopping anyone for: it is a practice site. */
function putBackAll(left: Left[]): void {
  for (const what of left) void putBack(what).catch(() => {});
}

interface PracticeLook {
  sim: unknown;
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

/** True when the practice site is already on a stopped pretend evening the tour can carry on with. */
async function onTourNight(): Promise<boolean> {
  const look = await api<PracticeLook>("/api/practice");
  return look.now.pretend && !look.now.running && look.now.date === TOUR_DATE;
}

export function TourProvider({ practice, children }: { practice: boolean; children: ReactNode }) {
  // The staff screens are only ever drawn in the browser, after the sign-in check, so this can be read at once.
  const [kept, setKept] = useState<Kept>(() => (practice ? readKept() : { place: null, finished: [], left: [] }));
  const [ended, setEnded] = useState(false);

  const keep = useCallback((next: Kept) => {
    setKept(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // A browser that will not keep it still runs the tour until the page is closed.
    }
  }, []);

  const start = useCallback(
    async (chapter = 0, fresh = false) => {
      const before = readKept();
      // A tour abandoned earlier (the browser was closed) may have left something changed.
      for (const what of before.left) await putBack(what).catch(() => {});
      if (fresh || chapter === 0 || !(await onTourNight().catch(() => false))) await startTourNight();
      setEnded(false);
      keep({ place: { chapter, step: 0 }, finished: before.finished, left: [] });
    },
    [keep],
  );

  const stop = useCallback(() => {
    const now = readKept();
    setEnded(false);
    keep({ place: null, finished: now.finished, left: [] });
    putBackAll(now.left);
  }, [keep]);

  const move = useCallback(
    (by: 1 | -1, did = false) => {
      const now = readKept();
      const place = now.place;
      if (!place) return;
      const chapter = chapters[place.chapter];
      if (by === 1) {
        const step = chapter.steps[place.step];
        let left = now.left;
        if (did && step.leaves && !left.includes(step.leaves)) left = [...left, step.leaves];
        if (step.restores && left.includes(step.restores)) {
          // The step that puts it back was skipped: the tour does it instead.
          if (!did) putBackAll([step.restores]);
          left = left.filter((what) => what !== step.restores);
        }
        if (place.step + 1 < chapter.steps.length) return keep({ ...now, left, place: { chapter: place.chapter, step: place.step + 1 } });
        const finished = now.finished.includes(chapter.id) ? now.finished : [...now.finished, chapter.id];
        if (place.chapter + 1 < chapters.length) return keep({ place: { chapter: place.chapter + 1, step: 0 }, finished, left });
        keep({ place: null, finished, left: [] });
        putBackAll(left);
        setEnded(true);
        return;
      }
      if (place.step > 0) return keep({ ...now, place: { chapter: place.chapter, step: place.step - 1 } });
      if (place.chapter > 0) keep({ ...now, place: { chapter: place.chapter - 1, step: chapters[place.chapter - 1].steps.length - 1 } });
    },
    [keep],
  );

  const controls = useMemo<TourControls>(
    () => (practice ? { available: true, place: kept.place, finished: kept.finished, start, stop } : none),
    [practice, kept, start, stop],
  );

  return (
    <TourContext.Provider value={controls}>
      {children}
      {practice && kept.place && <Coach key={`${kept.place.chapter}-${kept.place.step}`} place={kept.place} move={move} stop={stop} />}
      {practice && ended && <Finished onClose={() => setEnded(false)} />}
    </TourContext.Provider>
  );
}

/** How long a step waits for the thing it points at before showing itself without it. */
const GIVE_UP_MS = 2500;
/** How long the tick stays on show before the next step. */
const CELEBRATE_MS = 900;

type Stage = "going" | "waiting" | "showing" | "done";

function Coach({ place, move, stop }: { place: Place; move: (by: 1 | -1, did?: boolean) => void; stop: () => void }) {
  const chapter = chapters[place.chapter];
  const step: Step = chapter.steps[place.step];
  const pathname = usePathname();
  const router = useRouter();
  const here = pathname === step.path;

  const [stage, setStage] = useState<Stage>(here ? "waiting" : "going");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  /** What changes while a step is on show, kept out of React so the frame loop can use it. */
  const run = useRef({ since: 0, noted: undefined as unknown, pointed: false, lostAt: 0, reveals: 0, tidied: false, navShown: false, setUp: false, settingUp: false, stage: "" as Stage | "" });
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
        show("going");
        pointAt = shown(`.staff .nav a[href="${step.path}"]`);
        if (pointAt && !state.navShown) {
          // On a narrow screen the row of screens scrolls sideways, and the one wanted may be off the edge.
          state.navShown = true;
          pointAt.scrollIntoView({ block: "nearest", inline: "center" });
        }
      } else {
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
          // What the step points at is not there (never opened, or the person closed it): bring it back, unless the step is done with.
          if (step.reveal && state.lostAt && state.reveals < 3 && time - state.lostAt > (state.pointed ? 1500 : 700)) {
            const finished = state.stage === "done" || Boolean(step.done?.(state.pointed ? state.noted : undefined));
            state.lostAt = time;
            if (!finished) {
              state.reveals++;
              step.reveal();
            }
          }
          const ready = !step.target || pointAt !== null || waited > GIVE_UP_MS;
          if (ready && !state.pointed) {
            state.pointed = true;
            state.noted = step.note?.();
            pointAt?.scrollIntoView({ block: "center", inline: "nearest" });
            if (step.done?.(state.noted)) {
              // Nothing left to do here: say so and wait for Next, so going back does not bounce forward again.
              watching = false;
              setAlready(true);
            }
            show("showing");
          } else if (state.pointed && watching && step.done?.(state.noted)) show("done");
        }
      }
      draw(card.current, ring.current, pointAt);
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

  async function doIt() {
    setBusy(true);
    setProblem("");
    try {
      if (step.auto) await step.auto();
      else press(step.target?.() ?? null);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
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
          <button type="button" className="tour-x" onClick={stop} aria-label="Leave the tour">
            Leave the tour
          </button>
        </div>
        <div className="tour-bar" role="progressbar" aria-label="How far through the tour" aria-valuemin={0} aria-valuemax={stepTotal} aria-valuenow={before}>
          <span style={{ width: `${Math.round((before / stepTotal) * 100)}%` }} />
        </div>
        <div className="tour-body" aria-live="polite">
          {going ? (
            <>
              <h2>Next: {step.title}</h2>
              <p>
                This part is on another screen. Tap <b>{screen}</b> in the row of screens at the top.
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
              {already && <p className="tour-already">This one is already done. Tap Next.</p>}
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
          <span style={{ flex: 1 }} />
          {going ? (
            <button type="button" className="btn primary" onClick={() => router.push(step.path)}>
              Take me there
            </button>
          ) : step.done && !already ? (
            <>
              {(step.auto || step.target) && (
                <button type="button" className="btn" disabled={busy || stage === "done"} onClick={() => void doIt()}>
                  {step.autoLabel ?? "Do it for me"}
                </button>
              )}
              <button type="button" className="btn" disabled={stage === "done"} onClick={() => move(1)}>
                {before + 1 === stepTotal ? "Finish the tour" : "Skip"}
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" onClick={() => move(1)}>
              {before + 1 === stepTotal ? "Finish" : "Next"}
            </button>
          )}
        </div>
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

/** Puts the ring round what is pointed at, and the card beside it where there is room. */
function draw(card: HTMLDivElement | null, ring: HTMLDivElement | null, pointAt: HTMLElement | null): void {
  if (!card || !ring) return;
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
  const fitX = (x: number) => Math.min(Math.max(edge, x), Math.max(edge, width - w - edge));
  const fitY = (y: number) => Math.min(Math.max(edge, y), Math.max(edge, height - h - edge));
  let x: number;
  let y: number;
  if (!rect) {
    x = (width - w) / 2;
    y = fitY(height * 0.3);
  } else {
    const centred = fitX(rect.left + rect.width / 2 - w / 2);
    if (rect.bottom + gap + h <= height - edge) [x, y] = [centred, rect.bottom + gap];
    else if (rect.top - gap - h >= edge) [x, y] = [centred, rect.top - gap - h];
    else if (rect.right + gap + w <= width - edge) [x, y] = [rect.right + gap, fitY(rect.top)];
    else if (rect.left - gap - w >= edge) [x, y] = [rect.left - gap - w, fitY(rect.top)];
    // No room beside it (it fills the screen): the bottom right corner, where a screen's writing rarely reaches.
    else [x, y] = [width - w - edge, height - h - edge];
  }
  card.style.transform = `translate(${Math.round(fitX(x))}px, ${Math.round(y)}px)`;
  card.style.visibility = "visible";
}

function Finished({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function busyNight() {
    setBusy(true);
    try {
      await startBusyFriday();
      router.push("/staff");
      onClose();
    } catch (error) {
      setProblem(problemMessage(error));
      setBusy(false);
    }
  }

  return (
    <div className="tour-scrim">
      <div className="tour-welcome card" role="dialog" aria-modal="true" aria-label="The tour is finished">
        <h1>That is the whole tour</h1>
        <p>You have taken an order, baked it, changed it, handed it over, slowed the website down and changed the settings. That is the job.</p>
        <p>
          Want to feel a real rush? Start a busy Friday: orders keep arriving by themselves and you are the kitchen. Or carry on exploring the quiet
          evening you have now.
        </p>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void busyNight()}>
            {busy ? "Starting…" : "Start a busy Friday"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Keep exploring
          </button>
        </div>
        <p className="help">
          The tour and the list of shorthand are always under <b>Tour</b> in the top row.
        </p>
      </div>
    </div>
  );
}
