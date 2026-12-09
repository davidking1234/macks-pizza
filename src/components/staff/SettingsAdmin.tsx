"use client";

/** The admin's boxes on the Settings screen: the season, the ordering switches and the online order rules. */

import { useState } from "react";
import type { Settings } from "@/lib/settings";
import { SaveRow, Section, Switch, useSaver, type SectionProps } from "./settings-parts";
import { wholeNumber } from "./shared";

export function SeasonSection({ settings, allowed, save }: SectionProps) {
  const from = (data: Settings) => ({
    closed: data.season.closed,
    opensOn: data.season.opensOn ?? "",
    closesOn: data.season.closesOn ?? "",
    banner: data.season.banner,
    headline: data.season.headline,
    note: data.season.note,
  });
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));

  function set(changes: Partial<typeof draft>) {
    saver.touch();
    setDraft((before) => ({ ...before, ...changes }));
  }

  function submit() {
    void saver.run(async () => {
      const season = {
        closed: draft.closed,
        ...(draft.opensOn ? { opensOn: draft.opensOn } : {}),
        ...(draft.closesOn ? { closesOn: draft.closesOn } : {}),
        banner: draft.banner.trim(),
        headline: draft.headline.trim(),
        note: draft.note.trim(),
      };
      setDraft(from(await save({ season })));
    });
  }

  return (
    <Section id="season" title="Season" help="Shut the restaurant for the winter, and say what the website shows while it is shut." allowed={allowed} needs="admin" onSubmit={submit}>
      <Switch checked={draft.closed} onChange={(closed) => set({ closed })} title="Closed for the season">
        When this is on, nobody can order and the website shows the closed notice below.
      </Switch>
      <div className="fields two">
        <label className="field">
          First day of the season
          <span className="hint">Optional. Before this date the restaurant counts as closed.</span>
          <input type="date" className="input date" value={draft.opensOn} onChange={(event) => set({ opensOn: event.target.value })} />
        </label>
        <label className="field">
          Last day of the season
          <span className="hint">Optional. After this date the restaurant counts as closed.</span>
          <input type="date" className="input date" value={draft.closesOn} onChange={(event) => set({ closesOn: event.target.value })} />
        </label>
      </div>
      <h3>What the website says while closed</h3>
      <label className="field">
        Banner
        <span className="hint">The strip across the top of every page.</span>
        <input className="input wide" value={draft.banner} maxLength={200} onChange={(event) => set({ banner: event.target.value })} />
      </label>
      <label className="field">
        Headline
        <span className="hint">The large line on the home page.</span>
        <input className="input wide" value={draft.headline} maxLength={200} onChange={(event) => set({ headline: event.target.value })} />
      </label>
      <label className="field">
        Note
        <span className="hint">A smaller line under the headline.</span>
        <input className="input wide" value={draft.note} maxLength={300} onChange={(event) => set({ note: event.target.value })} />
      </label>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} label="Save season" />
    </Section>
  );
}

export function OrderingSwitchesSection({ settings, allowed, save }: SectionProps) {
  const from = (data: Settings) => ({
    onlineOrdering: data.onlineOrdering,
    dineInPhoneOrdering: data.dineInPhoneOrdering,
    dineInPayment: data.dineInPayment,
    walkInPhoneOrdering: data.walkInPhoneOrdering,
  });
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));

  function set(changes: Partial<typeof draft>) {
    saver.touch();
    setDraft((before) => ({ ...before, ...changes }));
  }

  function submit() {
    void saver.run(async () => {
      setDraft(from(await save(draft)));
    });
  }

  return (
    <Section id="switches" title="Ordering switches" help={allowed ? "Which ways of ordering are switched on. Nothing changes until you press Save." : "Which ways of ordering are switched on."} allowed={allowed} needs="admin" onSubmit={submit}>
      <Switch checked={draft.onlineOrdering} onChange={(onlineOrdering) => set({ onlineOrdering })} title="Online ordering for pickup">
        Customers can order and pay on the website and collect at their pickup time.
      </Switch>
      <Switch checked={draft.dineInPhoneOrdering} onChange={(dineInPhoneOrdering) => set({ dineInPhoneOrdering })} title="Phone ordering at tables">
        Guests scan the code on their table and order from their own phone. Print the codes on the Table codes screen.
      </Switch>
      <fieldset className="choice" disabled={!draft.dineInPhoneOrdering}>
        <legend>How tables pay when they order by phone</legend>
        <label className="tickline">
          <input type="radio" name="dineInPayment" checked={draft.dineInPayment === "phone"} onChange={() => set({ dineInPayment: "phone" })} />
          On their phone, by card, when they order
        </label>
        <label className="tickline">
          <input type="radio" name="dineInPayment" checked={draft.dineInPayment === "reader"} onChange={() => set({ dineInPayment: "reader" })} />
          To staff, at the card reader or the register
        </label>
      </fieldset>
      <Switch checked={draft.walkInPhoneOrdering} onChange={(walkInPhoneOrdering) => set({ walkInPhoneOrdering })} title="Phone ordering at the counter">
        Walk-in customers scan the code at the counter, then order and pay by card on their phone.
      </Switch>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} label="Save switches" />
    </Section>
  );
}

/** "2 hours", "1 hour 30 minutes", "45 minutes". */
function hoursAndMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (rest > 0 || hours === 0) parts.push(`${rest} ${rest === 1 ? "minute" : "minutes"}`);
  return parts.join(" ");
}

export function OnlineRulesSection({ settings, allowed, save }: SectionProps) {
  const from = (data: Settings) => ({
    preorderDays: String(data.preorderDays),
    maxPiesPerOnlineOrder: String(data.maxPiesPerOnlineOrder),
    cancelCutoffMinutes: String(data.cancelCutoffMinutes),
    tipPercents: data.tipPercents.join(", "),
    orderEmail: data.orderEmail,
  });
  const [draft, setDraft] = useState(() => from(settings));
  const saver = useSaver();
  const dirty = JSON.stringify(draft) !== JSON.stringify(from(settings));

  function set(changes: Partial<typeof draft>) {
    saver.touch();
    setDraft((before) => ({ ...before, ...changes }));
  }

  function submit() {
    void saver.run(async () => {
      const tips = draft.tipPercents
        .split(/[\s,;%]+/)
        .filter(Boolean)
        .map((entry) => wholeNumber(entry, "Tip choices"));
      if (tips.length === 0) throw new Error("Tip choices: give between one and four percents, such as 10, 15, 20.");
      setDraft(
        from(
          await save({
            preorderDays: wholeNumber(draft.preorderDays, "Days ahead"),
            maxPiesPerOnlineOrder: wholeNumber(draft.maxPiesPerOnlineOrder, "Most pies per online order"),
            cancelCutoffMinutes: wholeNumber(draft.cancelCutoffMinutes, "Cancel cut-off"),
            tipPercents: tips,
            orderEmail: draft.orderEmail.trim(),
          }),
        ),
      );
    });
  }

  const cutoff = /^\d+$/.test(draft.cancelCutoffMinutes.trim()) ? Number(draft.cancelCutoffMinutes) : undefined;

  return (
    <Section id="rules" title="Online order rules" help="What customers ordering on the website can and cannot do." allowed={allowed} needs="admin" onSubmit={submit}>
      <div className="fields two">
        <label className="field">
          Days ahead customers can order
          <span className="hint">0 means today only.</span>
          <input className="input small" inputMode="numeric" value={draft.preorderDays} onChange={(event) => set({ preorderDays: event.target.value })} />
        </label>
        <label className="field">
          Most pies in one online order
          <span className="hint">Bigger orders are told to call.</span>
          <input className="input small" inputMode="numeric" value={draft.maxPiesPerOnlineOrder} onChange={(event) => set({ maxPiesPerOnlineOrder: event.target.value })} />
        </label>
        <label className="field">
          Cancel cut-off, in minutes
          <span className="hint">
            {cutoff === undefined
              ? "Customers can cancel online, with a refund, until this long before pickup."
              : cutoff === 0
                ? "Customers can cancel online, with a refund, right up to their pickup time."
                : `Customers can cancel online, with a refund, until ${hoursAndMinutes(cutoff)} before pickup. After that they must call.`}
          </span>
          <input className="input small" inputMode="numeric" value={draft.cancelCutoffMinutes} onChange={(event) => set({ cancelCutoffMinutes: event.target.value })} />
        </label>
        <label className="field">
          Tip choices, in percent
          <span className="hint">One to four numbers with commas between them. Customers can always type their own amount or leave no tip.</span>
          <input className="input" value={draft.tipPercents} placeholder="10, 15, 20" onChange={(event) => set({ tipPercents: event.target.value })} />
        </label>
      </div>
      <label className="field">
        Email address for replies
        <span className="hint">When a customer replies to an order email, it goes here.</span>
        <input className="input" type="email" autoCapitalize="none" value={draft.orderEmail} onChange={(event) => set({ orderEmail: event.target.value })} />
      </label>
      <SaveRow saver={saver} dirty={dirty} allowed={allowed} label="Save rules" />
    </Section>
  );
}
