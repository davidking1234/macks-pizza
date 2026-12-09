"use client";

/** The emails the site has written to customers, newest first. */

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { explain, formatStamp } from "./shared";
import { StaffFrame, useStaff } from "./StaffGate";

interface Email {
  id: string;
  to: string;
  subject: string;
  body: string;
  createdAt: string;
  sent: boolean;
  /** Why it did not go out, when sending failed. */
  problem?: string;
}

export default function Emails() {
  const { practice, reload } = useStaff();
  const [emails, setEmails] = useState<Email[] | null>(null);
  /** False until the email service is connected: emails are only kept here. */
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    let alive = true;
    api<{ emails: Email[]; sending?: boolean }>("/api/staff/emails")
      .then((data) => {
        if (!alive) return;
        setEmails(data.emails);
        setSending(Boolean(data.sending));
        setProblem("");
      })
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [asked, reload]);

  return (
    <StaffFrame>
      {emails && !sending && (
        <div className="notice">
          {practice
            ? "This is the practice site: nothing here is really sent. These are the emails customers would have received."
            : "The email service is not connected yet, so these emails are kept here but not sent to customers."}
        </div>
      )}
      {emails && sending && practice && <div className="notice">Emails from the practice site are really sent, with [Practice] at the start of the subject.</div>}
      <div className="page">
        <div className="inner">
          <div className="card">
            <div className="actions" style={{ justifyContent: "space-between" }}>
              <h2>Emails to customers</h2>
              <button type="button" className="btn" onClick={() => setAsked((count) => count + 1)}>
                Check for new emails
              </button>
            </div>
            <p className="help">Order confirmations and cancellations, newest first. Tap one to read it.</p>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            {!emails && !problem && <p className="muted">Loading…</p>}
            {emails && emails.length === 0 && <p className="muted">No emails yet. One is written each time a customer orders or cancels online.</p>}
            {emails && emails.length > 0 && (
              <ul className="emails">
                {emails.map((email) => {
                  const isOpen = open === email.id;
                  return (
                    <li key={email.id} className={isOpen ? "open" : undefined}>
                      <button type="button" className="email-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : email.id)}>
                        <span className="subject">{email.subject}</span>
                        <span className="to">To {email.to}</span>
                        <span className="when">
                          {formatStamp(email.createdAt)}
                          {sending && (email.sent ? " · sent" : email.problem ? " · not sent" : " · waiting to send")}
                        </span>
                      </button>
                      {isOpen && email.problem && (
                        <p className="error" role="alert">
                          This email could not be sent. {email.problem}
                        </p>
                      )}
                      {isOpen && <div className="email-body">{email.body}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
            {emails && emails.length >= 100 && <p className="help">Showing the newest 100.</p>}
          </div>
        </div>
      </div>
    </StaffFrame>
  );
}
