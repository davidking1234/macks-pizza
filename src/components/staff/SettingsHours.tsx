"use client";

/** The manager's boxes on the Settings screen: pies per block, lead times, hours and special days. */

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { OpenHours, Settings, SpecialDay } from "@/lib/settings";
import { formatClock, formatDay, isDay, parseClock, toClockInput } from "@/lib/time";
import { SaveRow, Section, useSaver, type SectionProps } from "./settings-parts";
import { Confirm, dayNames, explain, weekOrder, wholeNumber } from "./shared";
import { useStaff } from "./StaffGate";

export function PiesPerBlockSection({ settings, allowed, save }: SectionProps) {
  const from = (data: Settings) => data.piesPerBlock.map((limits) => ({ max: String(limits.max), min: String(limits.min) }));
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));

  // Says which sharing numbers were lowered along with a maximum, after a save.
  const [lowered, setLowered] = useState("");

  function set(day: number, key: "max" | "min", value: string) {
    saver.touch();
    setLowered("");
    setDraft((before) => before.map((entry, index) => (index === day ? { ...entry, [key]: value } : entry)));
  }

  function submit() {
    void saver.run(async () => {
      const days: string[] = [];
      const piesPerBlock = draft.map((entry, day) => {
        const max = wholeNumber(entry.max, `${dayNames[day]} most pies`);
        let min = wholeNumber(entry.min, `${dayNames[day]} share numbers until`);
        // Bringing the most pies down below the sharing number brings that down with it. Only a sharing number typed above the most pies is refused.
        if (min > max && min === settings.piesPerBlock[day].min && max < settings.piesPerBlock[day].max) {
          min = max;
          days.push(`${dayNames[day]} now shares numbers until ${max}`);
        }
        return { max, min };
      });
      setDraft(from(await save({ piesPerBlock })));
      setLowered(days.length > 0 ? `${days.join(", ")} too, because that cannot be more than the most pies.` : "");
    });
  }

  return (
    <Section
      id="pies"
      title="Pies per block"
      allowed={allowed}
      needs="manager"
      onSubmit={submit}
      help={
        <>
          How many pies the kitchen takes in each five-minute block, for each day of the week. <b>Most pies:</b> no pickup order may push a block past this
          many pies. <b>Share numbers until:</b> a block has five pickup numbers, one for each minute. When all five are taken, online orders share a number
          until the block holds this many pies. The board tags those orders, so ask for the name as well as the number.
        </>
      }
    >
      <table className="table narrow">
        <thead>
          <tr>
            <th>Day</th>
            <th>Most pies</th>
            <th>Share numbers until</th>
          </tr>
        </thead>
        <tbody>
          {weekOrder.map((day) => (
            <tr key={day}>
              <td>{dayNames[day]}</td>
              <td>
                <input
                  className="input small"
                  inputMode="numeric"
                  aria-label={`${dayNames[day]} most pies`}
                  value={draft[day].max}
                  onChange={(event) => set(day, "max", event.target.value)}
                />
              </td>
              <td>
                <input
                  className="input small"
                  inputMode="numeric"
                  aria-label={`${dayNames[day]} share numbers until`}
                  value={draft[day].min}
                  onChange={(event) => set(day, "min", event.target.value)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} />
      {lowered && !dirty && (
        <p className="help" role="status">
          {lowered}
        </p>
      )}
    </Section>
  );
}

const leadFields = [
  { key: "pickupLeadMinutes", label: "Pickup lead time", hint: "The soonest an online customer can pick up: this many minutes after they order." },
  { key: "inPersonLeadMinutes", label: "In-person lead time", hint: "Table and counter orders go on the board this many minutes from when they are placed." },
  { key: "firstPickupAfterOpenMinutes", label: "First pickup after opening", hint: "The first pickup time of the day is this many minutes after opening." },
  { key: "lastPickupBeforeCloseMinutes", label: "Last pickup before closing", hint: "The last pickup time of the day is this many minutes before closing." },
] as const;

export function LeadTimesSection({ settings, allowed, save }: SectionProps) {
  const from = (data: Settings) => Object.fromEntries(leadFields.map((field) => [field.key, String(data[field.key])])) as Record<(typeof leadFields)[number]["key"], string>;
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));

  function submit() {
    void saver.run(async () => {
      const changes: Partial<Settings> = {};
      for (const field of leadFields) changes[field.key] = wholeNumber(draft[field.key], field.label);
      setDraft(from(await save(changes)));
    });
  }

  return (
    <Section id="lead" title="Lead times" help="All in minutes." allowed={allowed} needs="manager" onSubmit={submit}>
      <div className="fields two">
        {leadFields.map((field) => (
          <label className="field" key={field.key}>
            {field.label}
            <span className="hint">{field.hint}</span>
            <input
              className="input small"
              inputMode="numeric"
              value={draft[field.key]}
              onChange={(event) => {
                saver.touch();
                setDraft({ ...draft, [field.key]: event.target.value });
              }}
            />
          </label>
        ))}
      </div>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} />
    </Section>
  );
}

interface DayDraft {
  open: boolean;
  from: string;
  to: string;
}

const usual: OpenHours = { open: 11 * 60 + 30, close: 20 * 60 };

function dayDraft(hours: OpenHours | null): DayDraft {
  return { open: hours !== null, from: toClockInput((hours ?? usual).open), to: toClockInput((hours ?? usual).close) };
}

/** The hours typed for one day, or null when closed. Throws a message when a time is missing. */
function readHours(draft: DayDraft, label: string): OpenHours | null {
  if (!draft.open) return null;
  const open = parseClock(draft.from);
  const close = parseClock(draft.to);
  if (open === undefined || close === undefined) throw new Error(`${label}: please give an opening and a closing time, or mark it closed.`);
  return { open, close };
}

function hoursWords(hours: OpenHours | null | undefined): string {
  return hours ? `${formatClock(hours.open)} to ${formatClock(hours.close)}` : "Closed";
}

function HoursInputs({ draft, label, onChange }: { draft: DayDraft; label: string; onChange: (next: DayDraft) => void }) {
  return (
    <span className="hours-inputs">
      <label className="tickline">
        <input type="checkbox" checked={draft.open} onChange={(event) => onChange({ ...draft, open: event.target.checked })} aria-label={`${label}: open`} />
        Open
      </label>
      {draft.open ? (
        <span className="hours-range">
          <input type="time" className="input time" aria-label={`${label} opens at`} value={draft.from} onChange={(event) => onChange({ ...draft, from: event.target.value })} />
          <span>to</span>
          <input type="time" className="input time" aria-label={`${label} closes at`} value={draft.to} onChange={(event) => onChange({ ...draft, to: event.target.value })} />
        </span>
      ) : (
        <span className="muted">Closed all day</span>
      )}
    </span>
  );
}

interface SquareHours {
  connected: boolean;
  hours?: (OpenHours | null)[];
  differs?: boolean;
  message?: string;
}

export function HoursSection({ settings, allowed, save, replace }: SectionProps & { replace: (settings: Settings) => void }) {
  const from = (data: Settings) => data.weeklyHours.map(dayDraft);
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));
  /** Goes up when Square should be asked again. */
  const [squareAsk, setSquareAsk] = useState(0);

  function submit() {
    void saver.run(async () => {
      const weeklyHours = draft.map((entry, day) => readHours(entry, dayNames[day]));
      setDraft(from(await save({ weeklyHours })));
      setSquareAsk((count) => count + 1);
    });
  }

  return (
    <Section
      id="hours"
      title="Opening hours"
      help="The usual hours for each day of the week. Pickup times and ordering follow these. For one-off days, use Special days below."
      allowed={allowed}
      needs="manager"
      onSubmit={submit}
    >
      <div className="hours">
        {weekOrder.map((day) => (
          <div className="hours-row" key={day}>
            <b>{dayNames[day]}</b>
            <HoursInputs
              draft={draft[day]}
              label={dayNames[day]}
              onChange={(next) => {
                saver.touch();
                setDraft((before) => before.map((entry, index) => (index === day ? next : entry)));
              }}
            />
          </div>
        ))}
      </div>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} label="Save hours" />
      {allowed && (
        <SquareBox
          ours={settings.weeklyHours}
          unsaved={dirty}
          ask={squareAsk}
          onPulled={(next) => {
            replace(next);
            setDraft(from(next));
          }}
        />
      )}
    </Section>
  );
}

/** Square keeps its own copy of the opening hours. This box compares the two and copies either way. */
function SquareBox({ ours, unsaved, ask, onPulled }: { ours: (OpenHours | null)[]; unsaved: boolean; ask: number; onPulled: (settings: Settings) => void }) {
  const { reload } = useStaff();
  const [square, setSquare] = useState<SquareHours | null>(null);
  const [asked, setAsked] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmPush, setConfirmPush] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    let alive = true;
    api<SquareHours>("/api/staff/square-hours")
      .then((answer) => alive && setSquare(answer))
      // No Square yet, or it could not be reached: say so and carry on.
      .catch(() => alive && setSquare({ connected: false }));
    return () => {
      alive = false;
    };
  }, [ask, asked]);

  const act = useCallback(
    async (action: "pull" | "push") => {
      setBusy(true);
      setProblem("");
      setDone("");
      try {
        const answer = await api<{ settings: Settings }>("/api/staff/square-hours", { action });
        if (action === "pull" && answer.settings) onPulled(answer.settings);
        setDone(action === "pull" ? "Copied Square's hours here." : "Sent these hours to Square.");
        setAsked((count) => count + 1);
      } catch (error) {
        setProblem(explain(error, reload));
      } finally {
        setBusy(false);
        setConfirmPush(false);
      }
    },
    [onPulled, reload],
  );

  return (
    <div className="subcard" aria-live="polite">
      <h3>Square</h3>
      {!square && <p className="muted">Checking Square…</p>}
      {square && !square.connected && <p className="muted">{square.message ?? "Square is not connected yet."}</p>}
      {square?.connected && (
        <>
          {square.message && <p className="muted">{square.message}</p>}
          {square.differs && square.hours ? (
            <>
              <p>Square has different opening hours from the ones saved here.</p>
              <table className="table narrow stack">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Here</th>
                    <th>In Square</th>
                  </tr>
                </thead>
                <tbody>
                  {weekOrder.map((day) => {
                    const theirs = square.hours?.[day];
                    const same = hoursWords(ours[day]) === hoursWords(theirs);
                    return (
                      <tr key={day} className={same ? undefined : "differs"}>
                        <td>{dayNames[day]}</td>
                        <td data-label="Here">{hoursWords(ours[day])}</td>
                        <td data-label="In Square">
                          {hoursWords(theirs)}
                          {!same && <span className="chip check">DIFFERENT</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {unsaved && <p className="muted">Save or undo your changes above before copying either way.</p>}
              {!confirmPush ? (
                <div className="actions">
                  <button type="button" className="btn" disabled={busy || unsaved} onClick={() => act("pull")}>
                    Copy Square&apos;s hours here
                  </button>
                  <button type="button" className="btn" disabled={busy || unsaved} onClick={() => setConfirmPush(true)}>
                    Send these hours to Square
                  </button>
                </div>
              ) : (
                <Confirm
                  question="This changes the opening hours in the shop's Square account to match the ones saved here. Go ahead?"
                  yes={busy ? "Sending…" : "Yes, send them to Square"}
                  busy={busy}
                  onYes={() => act("push")}
                  onNo={() => setConfirmPush(false)}
                />
              )}
            </>
          ) : (
            <p className="muted">{square.differs ? "Square has different opening hours from the ones saved here." : "Square has the same opening hours as the ones saved here."}</p>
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
    </div>
  );
}

interface SpecialDraft extends DayDraft {
  /** Stays the same while the row is edited, for React. */
  key: number;
  date: string;
  note: string;
}

const rowsFrom = (days: SpecialDay[]): SpecialDraft[] => days.map((day, index) => ({ key: index, date: day.date, note: day.note ?? "", ...dayDraft(day.hours) }));
const plain = (rows: SpecialDraft[]) => JSON.stringify(rows.map((row) => ({ ...row, key: 0 })));

export function SpecialDaysSection({ settings, allowed, save }: SectionProps) {
  const [draft, setDraft] = useState(() => rowsFrom(settings.specialDays));
  /** The next unused row key. */
  const counter = useRef(settings.specialDays.length);
  const saver = useSaver();
  const dirty = plain(draft) !== plain(rowsFrom(settings.specialDays));

  function change(key: number, next: Partial<SpecialDraft>) {
    saver.touch();
    setDraft((before) => before.map((row) => (row.key === key ? { ...row, ...next } : row)));
  }

  function add() {
    saver.touch();
    const key = counter.current++;
    setDraft((before) => [...before, { key, date: "", note: "", open: false, from: toClockInput(usual.open), to: toClockInput(usual.close) }]);
  }

  function remove(key: number) {
    saver.touch();
    setDraft((before) => before.filter((row) => row.key !== key));
  }

  function submit() {
    void saver.run(async () => {
      const specialDays = draft.map((row) => {
        if (!isDay(row.date)) throw new Error("Each special day needs a date.");
        const note = row.note.trim();
        return { date: row.date, hours: readHours(row, formatDay(row.date)), ...(note ? { note } : {}) };
      });
      const rows = rowsFrom((await save({ specialDays })).specialDays);
      counter.current = rows.length;
      setDraft(rows);
    });
  }

  return (
    <Section
      id="special"
      title="Special days"
      help="Dates when the restaurant is closed or keeps different hours, such as a holiday or a private party. These win over the usual hours for that date."
      allowed={allowed}
      needs="manager"
      onSubmit={submit}
    >
      {draft.length === 0 && <p className="muted">No special days.</p>}
      <div className="specials">
        {draft.map((row) => {
          const label = isDay(row.date) ? formatDay(row.date) : "New special day";
          return (
            <div className="special-row" key={row.key}>
              <label className="field">
                Date
                <input type="date" className="input date" value={row.date} onChange={(event) => change(row.key, { date: event.target.value })} />
              </label>
              <div className="field">
                Hours
                <HoursInputs draft={row} label={label} onChange={(next) => change(row.key, next)} />
              </div>
              <label className="field grow">
                Note (optional)
                <input className="input" value={row.note} maxLength={120} placeholder="Fourth of July" onChange={(event) => change(row.key, { note: event.target.value })} />
              </label>
              {allowed && (
                <button type="button" className="btn danger" onClick={() => remove(row.key)} aria-label={`Remove ${label}`}>
                  Remove
                </button>
              )}
            </div>
          );
        })}
      </div>
      {allowed && (
        <div className="actions" style={{ marginBottom: 10 }}>
          <button type="button" className="btn" onClick={add}>
            Add a special day
          </button>
        </div>
      )}
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} label="Save special days" />
    </Section>
  );
}
