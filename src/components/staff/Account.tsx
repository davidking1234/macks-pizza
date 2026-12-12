"use client";

/** Change your own password. */

import { useState, type FormEvent } from "react";
import { api, problemMessage } from "@/lib/api";
import { PRACTICE_LOGIN } from "@/lib/practice-login";
import { StaffFrame, useStaff } from "./StaffGate";

export default function Account() {
  const staff = useStaff();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    if (next.length < 8) return setProblem("The new password needs at least 8 characters.");
    if (next !== again) return setProblem("The two new passwords do not match.");
    setBusy(true);
    setProblem("");
    try {
      await api("/api/staff/password", { current, next });
      setCurrent("");
      setNext("");
      setAgain("");
      setDone(true);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (staff.username === PRACTICE_LOGIN.username) {
    return (
      <StaffFrame>
        <div className="page staff-details">
          <div className="inner">
            <div className="card" style={{ maxWidth: 480 }}>
              <h2>My password</h2>
              <p className="help">
                You are signed in with the shared practice sign-in (<b>{staff.username}</b>). Everyone trying the practice site uses it, so its password stays
                as it is.
              </p>
              <p className="help">On the real site each person has their own sign-in and changes their own password here.</p>
            </div>
          </div>
        </div>
      </StaffFrame>
    );
  }

  return (
    <StaffFrame>
      <div className="page staff-details">
        <div className="inner">
          <form className="card" onSubmit={submit} style={{ maxWidth: 480 }}>
            <h2>My password</h2>
            <p className="help">
              You are signed in as {staff.name} (username <b>{staff.username}</b>).
              {staff.isKitchen && " This is the shared kitchen login: if you change its password, tell everyone who signs the kitchen devices in."}
            </p>
            <label className="field">
              Your password now
              <input className="input" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
            </label>
            <label className="field">
              New password
              <span className="hint">At least 8 characters.</span>
              <input className="input" type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} required />
            </label>
            <label className="field">
              New password again
              <input className="input" type="password" value={again} onChange={(event) => setAgain(event.target.value)} autoComplete="new-password" minLength={8} required />
            </label>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            {done && (
              <p className="ok" role="status">
                Your password has been changed. Use the new one next time you sign in.
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "Saving…" : "Change my password"}
            </button>
          </form>
        </div>
      </div>
    </StaffFrame>
  );
}
