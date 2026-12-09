"use client";

/**
 * Settings: everything staff can change without a developer. Each box saves
 * on its own. The server decides who may change what (`canChange`); a box
 * the person may not change is shown locked.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { drinks, salads, sizes, slices, specialtyPies, toppings } from "@/data/menu";
import { api, problemMessage } from "@/lib/api";
import type { Settings as SettingsData } from "@/lib/settings";
import { OnlineRulesSection, OrderingSwitchesSection, SeasonSection } from "./SettingsAdmin";
import { HoursSection, LeadTimesSection, PiesPerBlockSection, SpecialDaysSection } from "./SettingsHours";
import type { SectionProps } from "./settings-parts";
import { explain } from "./shared";
import { StaffFrame, useStaff } from "./StaffGate";

interface Loaded {
  settings: SettingsData;
  canChange: string[];
  /** The role the answer was for, to notice when the role switcher is used. */
  role: string;
}

export default function Settings() {
  const { role, reload, can } = useStaff();
  const [data, setData] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ settings: SettingsData; canChange: string[] }>("/api/staff/settings")
      .then((answer) => {
        if (!alive) return;
        setData({ ...answer, role });
        setProblem("");
      })
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [role, reload]);

  const save = useCallback(
    async (changes: Partial<SettingsData>) => {
      try {
        const answer = await api<{ settings: SettingsData }>("/api/staff/settings", changes);
        setData((before) => before && { ...before, settings: answer.settings });
        return answer.settings;
      } catch (error) {
        throw new Error(explain(error, reload));
      }
    },
    [reload],
  );

  /** Settings changed from outside a section's own Save, such as copying Square's hours. */
  const replace = useCallback((settings: SettingsData) => setData((before) => before && { ...before, settings }), []);

  const ready = data && data.role === role ? data : null;
  const allowed = (key: keyof SettingsData) => Boolean(ready?.canChange.includes(key));
  const props = (key: keyof SettingsData): SectionProps => ({ settings: ready!.settings, allowed: allowed(key), save });
  const showAdmin = can("manager");

  return (
    <StaffFrame>
      <div className="page">
        <div className="inner">
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          {!ready && !problem && <p className="muted">Loading the settings…</p>}
          {ready && (
            <>
              <nav className="jump" aria-label="On this screen">
                <a href="#sold-out">Sold out</a>
                <a href="#pies">Pies per block</a>
                <a href="#lead">Lead times</a>
                <a href="#hours">Opening hours</a>
                <a href="#special">Special days</a>
                {showAdmin && (
                  <>
                    <a href="#season">Season</a>
                    <a href="#switches">Ordering switches</a>
                    <a href="#rules">Online order rules</a>
                  </>
                )}
              </nav>
              <SoldOutSection {...props("soldOut")} />
              <PiesPerBlockSection {...props("piesPerBlock")} />
              <LeadTimesSection {...props("pickupLeadMinutes")} />
              <HoursSection {...props("weeklyHours")} replace={replace} />
              <SpecialDaysSection {...props("specialDays")} />
              {/* Employees do not need the office settings at all. */}
              {showAdmin && (
                <>
                  <SeasonSection {...props("season")} />
                  <OrderingSwitchesSection {...props("onlineOrdering")} />
                  <OnlineRulesSection {...props("preorderDays")} />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}

const soldOutGroups: { title: string; items: { id: string; name: string }[] }[] = [
  { title: "Sizes", items: sizes.map((size) => ({ id: size.id, name: size.name })) },
  { title: "Specialty pies", items: specialtyPies.map((pie) => ({ id: pie.id, name: pie.name })) },
  { title: "Toppings", items: toppings.map((name) => ({ id: name, name })) },
  { title: "Salads and drinks", items: [...salads, ...drinks].map((item) => ({ id: item.id, name: item.name })) },
  { title: "Slices", items: slices.map((item) => ({ id: item.id, name: item.name })) },
];

/** Ticking a box saves at once: there is no Save button here. */
function SoldOutSection({ settings, allowed, save }: SectionProps) {
  const [list, setList] = useState(settings.soldOut);
  const [waiting, setWaiting] = useState(0);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  /** What the server last agreed to, to go back to when a save fails. */
  const agreed = useRef(settings.soldOut);
  /** Saves go one after another, so quick ticks cannot overtake each other. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  function change(next: string[]) {
    setList(next);
    setProblem("");
    setSaved(false);
    setWaiting((count) => count + 1);
    queue.current = queue.current.then(async () => {
      try {
        const answer = await save({ soldOut: next });
        agreed.current = answer.soldOut;
        setSaved(true);
      } catch (error) {
        setProblem(problemMessage(error));
        setList(agreed.current);
      } finally {
        setWaiting((count) => count - 1);
      }
    });
  }

  const out = new Set(list);
  return (
    <section className="card section" id="sold-out" aria-labelledby="sold-out-title">
      <h2 id="sold-out-title">Sold out today</h2>
      <p className="help">
        Tick anything that has run out. Customers ordering online or on their phone cannot choose it. It is saved as soon as you tick it, and it stays sold out
        until someone unticks it, so clear the list at the end of the night.
      </p>
      {!allowed && <p className="locked">You can see this list but not change it.</p>}
      <div className="actions soldout-top">
        <b>{list.length === 0 ? "Nothing is marked sold out." : `${list.length} marked sold out.`}</b>
        {allowed && (
          <button type="button" className="btn" disabled={list.length === 0} onClick={() => change([])}>
            Clear all
          </button>
        )}
        <span aria-live="polite">
          {waiting > 0 ? <span className="muted">Saving…</span> : saved && !problem ? <span className="ok">Saved</span> : null}
        </span>
        {problem && (
          <span className="error" role="alert">
            {problem}
          </span>
        )}
      </div>
      {soldOutGroups.map((group) => (
        <fieldset key={group.title} disabled={!allowed} className="ticks">
          <legend>{group.title}</legend>
          {group.items.map((item) => (
            <label key={item.id} className={out.has(item.id) ? "tick on" : "tick"}>
              <input
                type="checkbox"
                checked={out.has(item.id)}
                onChange={(event) => change(event.target.checked ? [...list, item.id] : list.filter((id) => id !== item.id))}
              />
              {item.name}
            </label>
          ))}
        </fieldset>
      ))}
    </section>
  );
}
