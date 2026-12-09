"use client";

/** The frame every box on the Settings screen shares: a title, a lock, and a Save row. */

import { useState, type FormEvent, type ReactNode } from "react";
import { problemMessage } from "@/lib/api";
import type { Settings } from "@/lib/settings";

export interface SectionProps {
  settings: Settings;
  /** False shows the section but locks it. */
  allowed: boolean;
  /** Saves these settings and gives back all the settings as the server now has them. */
  save: (changes: Partial<Settings>) => Promise<Settings>;
}

export interface Saver {
  busy: boolean;
  problem: string;
  saved: boolean;
  /** Runs a save: shows "Saved", or the message of whatever it throws. */
  run: (work: () => Promise<void>) => Promise<void>;
  /** Forget "Saved" and any problem, when the person starts typing again. */
  touch: () => void;
}

export function useSaver(): Saver {
  const [state, setState] = useState({ busy: false, problem: "", saved: false });
  return {
    ...state,
    async run(work) {
      setState({ busy: true, problem: "", saved: false });
      try {
        await work();
        setState({ busy: false, problem: "", saved: true });
      } catch (error) {
        setState({ busy: false, problem: problemMessage(error), saved: false });
      }
    },
    touch() {
      if (state.problem || state.saved) setState({ busy: false, problem: "", saved: false });
    },
  };
}

export function Section({
  id,
  title,
  help,
  allowed,
  needs,
  onSubmit,
  children,
}: {
  id: string;
  title: string;
  help?: ReactNode;
  allowed: boolean;
  /** Who can change this section, for the note shown when it is locked. */
  needs: "manager" | "admin";
  onSubmit?: () => void;
  children: ReactNode;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (allowed) onSubmit?.();
  }
  return (
    <form className="card section" id={id} onSubmit={submit} noValidate>
      <h2>{title}</h2>
      {help && <p className="help">{help}</p>}
      {!allowed && (
        <p className="locked">
          {needs === "admin" ? "Only an admin can change these. Ask an admin if one needs changing." : "Only a manager or an admin can change these. Ask a manager if one needs changing."}
        </p>
      )}
      <fieldset disabled={!allowed}>{children}</fieldset>
    </form>
  );
}

/** The Save button with what happened beside it. Hidden when the section is locked. */
export function SaveRow({ saver, dirty, allowed, label = "Save" }: { saver: Saver; dirty: boolean; allowed: boolean; label?: string }) {
  if (!allowed) return null;
  return (
    <div className="actions saverow">
      <button className="btn primary" disabled={saver.busy || !dirty}>
        {saver.busy ? "Saving…" : label}
      </button>
      {dirty && !saver.busy && !saver.problem && <span className="muted">Changed, not saved yet.</span>}
      {saver.saved && !dirty && (
        <span className="ok" role="status">
          Saved
        </span>
      )}
      {saver.problem && (
        <span className="error" role="alert">
          {saver.problem}
        </span>
      )}
    </div>
  );
}

/** A tick box with a bold line and a line of explanation, as on a light switch label. */
export function Switch({ checked, onChange, title, children }: { checked: boolean; onChange: (checked: boolean) => void; title: string; children?: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <div>
        <b>{title}</b>
        {children && <span>{children}</span>}
      </div>
    </label>
  );
}
