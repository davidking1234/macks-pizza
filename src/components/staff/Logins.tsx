"use client";

/** Who can sign in to the staff screens. Admins add people, change roles and hand out new passcodes. */

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { Confirm, explain } from "./shared";
import { StaffFrame, useStaff, type Role } from "./StaffGate";

interface Login {
  id: string;
  name: string;
  username: string;
  role: Role;
  isKitchen: boolean;
  active: boolean;
  mustChangePassword: boolean;
}

interface Answer {
  passcode?: string;
  staff: Login[];
}

const roleNames: Record<Role, string> = { employee: "Employee", manager: "Manager", admin: "Admin" };
const roleHelp: Record<Role, string> = {
  employee: "the board, orders and sold out items",
  manager: "also hours, pies per block and lead times",
  admin: "also refunds, logins, switches, season and reports",
};

/** A passcode that was just made. It is shown once and then gone. */
interface Handout {
  name: string;
  username: string;
  passcode: string;
  /** True when the person picks their own password at first sign-in. */
  mustChange: boolean;
}

export default function Logins() {
  const { reload, username: myUsername } = useStaff();
  const [logins, setLogins] = useState<Login[] | null>(null);
  const [problem, setProblem] = useState("");
  const [handout, setHandout] = useState<Handout | null>(null);
  const [busy, setBusy] = useState(false);
  /** The row being asked "are you sure?", and about what. */
  const [asking, setAsking] = useState<{ id: string; what: "reset" | "off" | "role"; role?: Role } | null>(null);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [isKitchen, setIsKitchen] = useState(false);
  const [addProblem, setAddProblem] = useState("");

  useEffect(() => {
    let alive = true;
    api<Answer>("/api/staff/logins")
      .then((data) => alive && setLogins(data.staff))
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [reload]);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setAddProblem("");
    try {
      const data = await api<Answer>("/api/staff/logins", { name, username, role, isKitchen });
      setLogins(data.staff);
      if (data.passcode) setHandout({ name: name.trim(), username: username.trim().toLowerCase(), passcode: data.passcode, mustChange: !isKitchen });
      setName("");
      setUsername("");
      setRole("employee");
      setIsKitchen(false);
    } catch (error) {
      setAddProblem(explain(error, reload));
    } finally {
      setBusy(false);
    }
  }

  async function change(login: Login, changes: { role?: Role; active?: boolean; resetPassword?: boolean }) {
    setBusy(true);
    setProblem("");
    try {
      const data = await api<Answer>(`/api/staff/logins/${login.id}`, changes);
      setLogins(data.staff);
      if (data.passcode) setHandout({ name: login.name, username: login.username, passcode: data.passcode, mustChange: true });
      // After changing your own role, the screens you may open change too.
      if (login.username === myUsername) reload();
    } catch (error) {
      setProblem(explain(error, reload));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  return (
    <StaffFrame>
      <div className="page">
        <div className="inner">
          {handout && (
            <div className="card handout" role="status">
              <h2>
                Passcode for {handout.name} (sign-in name {handout.username})
              </h2>
              <p className="passcode">{handout.passcode}</p>
              <p>
                <b>Write it down or tell them now. It will not be shown again.</b>{" "}
                {handout.mustChange
                  ? "The first time they sign in with it, they are asked to choose their own password."
                  : "This is the password for the shared kitchen device. It stays signed in once someone has typed it."}
              </p>
              <button type="button" className="btn" onClick={() => setHandout(null)}>
                Done, I have it
              </button>
            </div>
          )}

          <div className="card">
            <h2>Logins</h2>
            <p className="help">Everyone who can sign in to the staff screens. Switch a login off when someone leaves: their orders and history stay.</p>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            {!logins && !problem && <p className="muted">Loading…</p>}
            {logins && (
              <table className="table stack logins-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Sign-in name</th>
                    <th>Role</th>
                    <th>Active</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {logins.map((login) => {
                    const me = login.username === myUsername;
                    return (
                      <tr key={login.id} className={login.active ? undefined : "off"}>
                        <td className="name">
                          {login.name}
                          {me && <span className="muted"> (you)</span>}
                          {login.isKitchen && <span className="chip togo">KITCHEN DEVICE</span>}
                        </td>
                        <td data-label="Sign-in name">{login.username}</td>
                        <td data-label="Role">
                          <select
                            className="input role"
                            aria-label={`Role for ${login.name}`}
                            value={login.role}
                            disabled={busy}
                            onChange={(event) => {
                              const next = event.target.value as Role;
                              // Changing your own role can lock you out of this screen, so ask first.
                              if (me) setAsking({ id: login.id, what: "role", role: next });
                              else void change(login, { role: next });
                            }}
                          >
                            {(Object.keys(roleNames) as Role[]).map((key) => (
                              <option key={key} value={key}>
                                {roleNames[key]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td data-label="Active">
                          {login.active ? "Yes" : <b>Switched off</b>}
                          {login.active && login.mustChangePassword && <span className="muted"> · has not signed in with the passcode yet</span>}
                        </td>
                        <td className="row-actions">
                          {asking?.id === login.id ? (
                            <Confirm
                              question={
                                asking.what === "reset"
                                  ? `Give ${login.name} a new passcode? Their old password stops working and they are signed out everywhere.`
                                  : asking.what === "role"
                                    ? `Change your own role to ${roleNames[asking.role ?? login.role].toLowerCase()}? You will no longer be able to open this screen, and another admin will have to change it back.`
                                    : `Switch off ${login.name}'s login? They are signed out and cannot sign in until it is switched back on.`
                              }
                              yes={asking.what === "reset" ? "Yes, new passcode" : asking.what === "role" ? "Yes, change my role" : "Yes, switch it off"}
                              busy={busy}
                              onYes={() => change(login, asking.what === "reset" ? { resetPassword: true } : asking.what === "role" ? { role: asking.role } : { active: false })}
                              onNo={() => setAsking(null)}
                            />
                          ) : me ? (
                            <Link href="/staff/account">Change my password</Link>
                          ) : (
                            <span className="actions">
                              <button type="button" className="btn" disabled={busy} onClick={() => setAsking({ id: login.id, what: "reset" })}>
                                New passcode
                              </button>
                              {login.active ? (
                                <button type="button" className="btn danger" disabled={busy} onClick={() => setAsking({ id: login.id, what: "off" })}>
                                  Switch off
                                </button>
                              ) : (
                                <button type="button" className="btn" disabled={busy} onClick={() => change(login, { active: true })}>
                                  Switch back on
                                </button>
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <form className="card" onSubmit={add}>
            <h2>Add a login</h2>
            <p className="help">You get a starting passcode to give to the person. They choose their own password the first time they sign in.</p>
            <div className="fields two">
              <label className="field">
                Name
                <input className="input" value={name} onChange={(event) => setName(event.target.value)} required autoComplete="off" />
              </label>
              <label className="field">
                Sign-in name
                <span className="hint">What they type to sign in. Letters, numbers, dots and dashes, no spaces.</span>
                <input className="input" value={username} onChange={(event) => setUsername(event.target.value)} required autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
              </label>
              <label className="field">
                Role
                <span className="hint">
                  {roleNames[role]}: {roleHelp[role]}.
                </span>
                <select className="input" value={role} onChange={(event) => setRole(event.target.value as Role)}>
                  {(Object.keys(roleNames) as Role[]).map((key) => (
                    <option key={key} value={key}>
                      {roleNames[key]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="switch">
              <input type="checkbox" checked={isKitchen} onChange={(event) => setIsKitchen(event.target.checked)} />
              <div>
                <b>Shared kitchen device</b>
                <span>A login for a tablet in the kitchen that several people use. It keeps the passcode as its password and stays signed in.</span>
              </div>
            </label>
            {addProblem && (
              <p className="error" role="alert">
                {addProblem}
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "Working…" : "Add the login"}
            </button>
          </form>
        </div>
      </div>
    </StaffFrame>
  );
}
