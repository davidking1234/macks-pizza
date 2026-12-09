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
}

export default function Emails() {
  const { practice, reload } = useStaff();
  const [emails, setEmails] = useState<Email[] | null>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    let alive = true;
    api<{ emails: Email[] }>("/api/staff/emails")
      .then((data) => {
        if (!alive) return;
        setEmails(data.emails);
        setProblem("");
      })
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [asked, reload]);

  return (
    <StaffFrame>
      {practice && <div className="notice">This is the practice site: nothing here is really sent. These are the emails customers would have received.</div>}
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
                          {!practice && (email.sent ? " · sent" : " · not sent yet")}
                        </span>
                      </button>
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
