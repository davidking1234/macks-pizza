"use client";

/**
 * The control room of the practice site: start a made-up night, move the
 * pretend clock, and open the screens to try them as staff or as a customer.
 */

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { formatClock, formatDay, parseClock, toClockInput } from "@/lib/time";
import { forgetSeen, keepSeen, lastSeen } from "./seen";
import { Switch } from "./settings-parts";
import { Confirm, explain } from "./shared";
import { StaffFrame, useStaff } from "./StaffGate";

type Scenario = "busy" | "steady" | "quiet";

interface PracticeState {
  practice: boolean;
  sim: { scenario: Scenario; autoOrders: boolean; autoKitchen: boolean } | null;
  now: { date: string; minutes: number; pretend: boolean; running: boolean; speed: number };
}

const scenarioNames: Record<Scenario, string> = { busy: "Busy Friday night", steady: "Steady", quiet: "Quiet" };
const speeds = [1, 2, 5, 10, 30, 60];
const speedName = (speed: number) => (speed === 1 ? "Real speed" : `${speed} times faster`);

const quickPicks: { label: string; scenario: Scenario; date: string; minutes: number }[] = [
  { label: "Friday 6:15 PM, busy", scenario: "busy", date: "2027-07-09", minutes: 18 * 60 + 15 },
  { label: "Saturday 5:00 PM, steady", scenario: "steady", date: "2027-07-10", minutes: 17 * 60 },
  { label: "Sunday 1:00 PM, quiet", scenario: "quiet", date: "2027-07-11", minutes: 13 * 60 },
];

const POLL_MS = 4000;

export default function Practice() {
  const { practice, reload, realRole } = useStaff();
  const [state, setState] = useState<PracticeState | null>(() => lastSeen<PracticeState>("/api/practice"));
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [note, setNote] = useState("");

  const [scenario, setScenario] = useState<Scenario>("busy");
  const [date, setDate] = useState("2027-07-09");
  const [time, setTime] = useState("18:15");
  const [speed, setSpeed] = useState(1);
  const [autoOrders, setAutoOrders] = useState(true);
  const [autoKitchen, setAutoKitchen] = useState(true);

  const look = useCallback(async () => {
    try {
      setState(await api<PracticeState>("/api/practice"));
      setProblem("");
    } catch (error) {
      setProblem(explain(error, reload));
    }
  }, [reload]);

  // Coming back to this screen shows it as it was, while a fresh look is on its way.
  useEffect(() => {
    if (state) keepSeen("/api/practice", state);
  }, [state]);

  useEffect(() => {
    if (!practice) return;
    const first = window.setTimeout(() => void look(), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void look();
    }, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [practice, look]);

  async function act(body: Record<string, unknown>, done = "") {
    setBusy(true);
    setProblem("");
    setNote("");
    try {
      const next = await api<PracticeState>("/api/practice", body);
      // A new night, a wipe or a moved clock changes what every other screen last saw.
      forgetSeen();
      setState(next);
      setNote(done);
    } catch (error) {
      setProblem(explain(error, reload));
    } finally {
      setBusy(false);
      setConfirmWipe(false);
    }
  }

  /** Shows a switch or the speed as changed at once, then tells the server. */
  function flip(body: Record<string, unknown>, next: (before: PracticeState) => PracticeState) {
    setState((before) => before && next(before));
    void act(body);
  }

  function start(event: FormEvent) {
    event.preventDefault();
    const minutes = parseClock(time);
    if (!date || minutes === undefined) return setProblem("Choose a day and a time for the practice night.");
    void act({ action: "start", scenario, date, minutes, speed, autoOrders, autoKitchen }, "The practice night has started. Open the order board to watch it.");
  }

  if (!practice) {
    return (
      <StaffFrame>
        <div className="page">
          <div className="inner card">
            <h2>This is the live site</h2>
            <p className="help">Practice nights and pretend orders are only on the practice site, so nothing here can be mixed up with real orders.</p>
          </div>
        </div>
      </StaffFrame>
    );
  }

  const now = state?.now;
  const sim = state?.sim;

  return (
    <StaffFrame>
      <div className="page">
        <div className="inner">
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          {note && (
            <p className="ok" role="status">
              {note}
            </p>
          )}

          {now?.pretend && (
            <div className="card">
              <h2>The practice night now</h2>
              <p className="pretend-time" aria-live="off">
                <b>{formatClock(now.minutes)}</b> {formatDay(now.date)}
              </p>
              <p className="help">
                {now.running ? `The pretend clock is running at ${now.speed === 1 ? "real speed" : `${now.speed} times real speed`}.` : "The pretend clock is paused."}{" "}
                {sim
                  ? `${scenarioNames[sim.scenario]}: ${sim.autoOrders ? "new orders keep arriving" : "no new orders are arriving"}, and ${
                      sim.autoKitchen ? "the kitchen stamps pies by itself" : "you stamp the pies"
                    }.`
                  : "Nothing is being made up: the orders on the board stay as they are."}{" "}
                Keep the order board open in another tab: the night moves along while a board is watching.
              </p>
              <div className="actions">
                <button type="button" className="btn primary" disabled={busy} onClick={() => act({ action: "clock", running: !now.running })}>
                  {now.running ? "Pause the clock" : "Start the clock again"}
                </button>
                <label className="inline">
                  Speed
                  <select className="input" value={now.speed} disabled={busy} onChange={(event) => {
                      const value = Number(event.target.value);
                      flip({ action: "clock", speed: value }, (before) => ({ ...before, now: { ...before.now, speed: value } }));
                    }}>
                    {speeds.map((value) => (
                      <option key={value} value={value}>
                        {speedName(value)}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "jump", minutes: 15 })}>
                  Jump ahead 15 minutes
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "jump", minutes: 60 })}>
                  Jump ahead 1 hour
                </button>
              </div>
              {sim && (
                <div className="practice-switches">
                  <Switch checked={sim.autoOrders} onChange={(value) => flip({ action: "update", autoOrders: value }, (before) => ({ ...before, sim: before.sim && { ...before.sim, autoOrders: value } }))} title="New orders keep arriving">
                    Made-up customers order online, phone in and sit down, as on a real night.
                  </Switch>
                  <Switch checked={sim.autoKitchen} onChange={(value) => flip({ action: "update", autoKitchen: value }, (before) => ({ ...before, sim: before.sim && { ...before.sim, autoKitchen: value } }))} title="The kitchen stamps pies by itself">
                    Turn this off to practice stamping pies IN and OUT yourself.
                  </Switch>
                </div>
              )}
              <div className="actions" style={{ marginTop: 12 }}>
                {sim && (
                  <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "stop" }, "No more orders are being made up. The ones on the board stay.")}>
                    Stop making up orders
                  </button>
                )}
                <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "realTime" }, "Back to the real day and time.")}>
                  Go back to the real time
                </button>
              </div>
            </div>
          )}

          <form className="card" onSubmit={start}>
            <h2>{now?.pretend ? "Start another practice night" : "Start a practice night"}</h2>
            <p className="help">
              Fills the board with made-up orders as if it were that day and time, then lets the night play out. <b>Starting replaces any orders already on that day.</b>{" "}
              No real money and no real emails are involved.
            </p>
            <div className="actions picks" role="group" aria-label="Quick picks">
              {quickPicks.map((pick) => (
                <button
                  key={pick.label}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setScenario(pick.scenario);
                    setDate(pick.date);
                    setTime(toClockInput(pick.minutes));
                  }}
                >
                  {pick.label}
                </button>
              ))}
            </div>
            <div className="fields two" style={{ marginTop: 12 }}>
              <label className="field">
                How busy
                <select className="input" value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
                  {(Object.keys(scenarioNames) as Scenario[]).map((key) => (
                    <option key={key} value={key}>
                      {scenarioNames[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Speed
                <select className="input" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
                  {speeds.map((value) => (
                    <option key={value} value={value}>
                      {speedName(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                The pretend day
                <input type="date" className="input date" value={date} onChange={(event) => setDate(event.target.value)} required />
              </label>
              <label className="field">
                The pretend time
                <input type="time" className="input time" value={time} onChange={(event) => setTime(event.target.value)} required />
              </label>
            </div>
            <Switch checked={autoOrders} onChange={setAutoOrders} title="New orders keep arriving">
              Made-up customers keep ordering as the night goes on.
            </Switch>
            <Switch checked={autoKitchen} onChange={setAutoKitchen} title="The kitchen stamps pies by itself">
              Turn this off to practice stamping pies IN and OUT yourself.
            </Switch>
            <button className="btn primary" disabled={busy} style={{ marginTop: 8 }}>
              {busy ? "Working…" : "Start the practice night"}
            </button>
          </form>

          <div className="card">
            <h2>Try it as…</h2>
            <p className="help">Each one opens in a new tab, so you can keep this screen open.</p>
            <div className="try">
              <a className="try-card" href="/staff" target="_blank" rel="noreferrer">
                <b>The kitchen: the order board</b>
                <span>Stamp pies IN and OUT, type a phone order such as &quot;P 1/2 pep 650 Kelly&quot;, and tap an order to change it.</span>
              </a>
              <a className="try-card" href="/order" target="_blank" rel="noreferrer">
                <b>A customer ordering online</b>
                <span>Build a pie, pick a pickup time, pay with a test card, then watch the order arrive on the board.</span>
              </a>
              <a className="try-card" href="/t/b2" target="_blank" rel="noreferrer">
                <b>A table ordering by phone</b>
                <span>What a guest at Booth 2 sees after scanning the code on the table. Switch table ordering on in Settings first.</span>
              </a>
              <a className="try-card" href="/counter" target="_blank" rel="noreferrer">
                <b>A walk-in at the counter</b>
                <span>Order and pay on a phone to take away. Switch counter ordering on in Settings first.</span>
              </a>
            </div>
            <h3>Test cards</h3>
            <p>
              No real money moves on the practice site. Pay with card number <b className="cardno">4111 1111 1111 1111</b> to be approved, or{" "}
              <b className="cardno">4000 0000 0000 0002</b> to see a card being declined.
            </p>
            {realRole !== "employee" && (
              <>
                <h3>See it as someone else</h3>
                <p>
                  The box at the top right with your name lets you see these screens as {realRole === "admin" ? "a manager or an employee" : "an employee"}, to check what
                  each role can and cannot do. Choose your own role there to come back.
                </p>
              </>
            )}
          </div>

          <div className="card">
            <h2>Start clean</h2>
            <p className="help">Removes every practice order, email and log entry, and goes back to the real time. Settings and logins stay.</p>
            {!confirmWipe ? (
              <button type="button" className="btn danger" disabled={busy} onClick={() => setConfirmWipe(true)}>
                Wipe all practice orders
              </button>
            ) : (
              <Confirm
                question="Remove every practice order, email and log entry? This cannot be undone."
                yes={busy ? "Wiping…" : "Yes, wipe them"}
                busy={busy}
                onYes={() => act({ action: "reset" }, "All practice orders are gone.")}
                onNo={() => setConfirmWipe(false)}
              />
            )}
          </div>
        </div>
      </div>
    </StaffFrame>
  );
}
