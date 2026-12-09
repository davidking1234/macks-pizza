"use client";

/**
 * Wraps every staff screen. It finds out who is signed in, shows the sign-in
 * form when nobody is, and gives the screens inside it the person's name and
 * role through `useStaff()`.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, problemMessage } from "@/lib/api";

export type Role = "employee" | "manager" | "admin";
const rank: Record<Role, number> = { employee: 1, manager: 2, admin: 3 };
const roleNames: Record<Role, string> = { employee: "Employee", manager: "Manager", admin: "Admin" };

export interface StaffInfo {
  name: string;
  username: string;
  role: Role;
  realRole: Role;
  isKitchen: boolean;
  practice: boolean;
  /** True when the role is at least this one. */
  can: (role: Role) => boolean;
  reload: () => void;
}

interface Me {
  user: { name: string; username: string; role: Role; realRole: Role; isKitchen: boolean; mustChangePassword: boolean } | null;
  practice: boolean;
}

const StaffContext = createContext<StaffInfo | null>(null);

export function useStaff(): StaffInfo {
  const staff = useContext(StaffContext);
  if (!staff) throw new Error("useStaff must be used inside StaffGate");
  return staff;
}

export default function StaffGate({ children, need = "employee" }: { children: ReactNode; need?: Role }) {
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState("");

  const reload = useCallback(() => {
    api<Me>("/api/staff/me")
      .then((data) => {
        setMe(data);
        setProblem("");
      })
      .catch((error) => setProblem(problemMessage(error)));
  }, []);
  useEffect(reload, [reload]);

  if (problem && !me) {
    return (
      <div className="signin">
        <div className="card">
          <h1>Mack&apos;s staff</h1>
          <p className="error">{problem}</p>
          <button className="btn" onClick={reload}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!me) return <div className="signin muted">Loading…</div>;
  if (!me.user) return <SignIn practice={me.practice} onDone={reload} />;
  if (me.user.mustChangePassword) return <NewPassword name={me.user.name} onDone={reload} />;

  const user = me.user;
  const staff: StaffInfo = { ...user, practice: me.practice, can: (role) => rank[user.role] >= rank[role], reload };
  return (
    <StaffContext.Provider value={staff}>
      {staff.can(need) ? (
        children
      ) : (
        <StaffFrame>
          <div className="page">
            <div className="inner card">
              <h2>{need === "admin" ? "Admins only" : "Managers and admins only"}</h2>
              <p className="help">
                You are signed in as {user.name} ({roleNames[user.role].toLowerCase()}). Ask an admin if you need this screen.
              </p>
              <Link className="btn" href="/staff">
                Back to the board
              </Link>
            </div>
          </div>
        </StaffFrame>
      )}
    </StaffContext.Provider>
  );
}

function SignIn({ practice, onDone }: { practice: boolean; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await api("/api/staff/login", { username, password });
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signin">
      <form className="card" onSubmit={submit}>
        <h1>
          Mack&apos;s staff {practice && <span className="practice">PRACTICE</span>}
        </h1>
        <p className="help muted">Sign in to see the order board.</p>
        <label className="field">
          Sign-in name
          <input className="input" value={username} onChange={(event) => setUsername(event.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
        </label>
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

function NewPassword({ name, onDone }: { name: string; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next !== again) return setProblem("The two new passwords do not match.");
    setBusy(true);
    setProblem("");
    try {
      await api("/api/staff/password", { current, next });
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signin">
      <form className="card" onSubmit={submit}>
        <h1>Welcome, {name.split(" ")[0]}</h1>
        <p className="help muted">Please choose your own password before you start. At least 8 characters.</p>
        <label className="field">
          The passcode you were given
          <input className="input" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
        </label>
        <label className="field">
          New password
          <input className="input" type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        <label className="field">
          New password again
          <input className="input" type="password" value={again} onChange={(event) => setAgain(event.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Save and continue"}
        </button>
      </form>
    </div>
  );
}

const links: { href: string; label: string; need: Role; practiceOnly?: boolean }[] = [
  { href: "/staff", label: "Order board", need: "employee" },
  { href: "/staff/orders", label: "Orders", need: "employee" },
  { href: "/staff/settings", label: "Settings", need: "employee" },
  { href: "/staff/emails", label: "Emails", need: "employee" },
  { href: "/staff/reports", label: "Reports", need: "admin" },
  { href: "/staff/tables", label: "Table codes", need: "admin" },
  { href: "/staff/logins", label: "Logins", need: "admin" },
  { href: "/staff/practice", label: "Practice night", need: "employee", practiceOnly: true },
  { href: "/staff/account", label: "My password", need: "employee" },
];

/** The navy bar and the row of links at the top of every staff screen. */
export function StaffFrame({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  const staff = useStaff();
  const pathname = usePathname();

  async function switchRole(role: string) {
    if (role === "customer") {
      window.open("/order", "_blank");
      return;
    }
    await api("/api/staff/role", { role: role === staff.realRole ? null : role }).catch(() => {});
    staff.reload();
  }

  async function signOut() {
    await api("/api/staff/logout", {}).catch(() => {});
    staff.reload();
  }

  return (
    <>
      <div className="bar">
        <Link className="brand" href="/staff">
          Mack&apos;s order board
        </Link>
        {staff.practice && <span className="practice">PRACTICE</span>}
        {bar}
        <div className="tools">
          {staff.realRole !== "employee" && (
            <select aria-label="See the site as" value={staff.role} onChange={(event) => switchRole(event.target.value)}>
              {(["admin", "manager", "employee"] as Role[])
                .filter((role) => rank[role] <= rank[staff.realRole])
                .map((role) => (
                  <option key={role} value={role}>
                    {staff.name.split(" ")[0]}: {roleNames[role]}
                  </option>
                ))}
              <option value="customer">Open the customer site</option>
            </select>
          )}
          <button type="button" onClick={signOut}>
            Sign out{staff.realRole === "employee" ? ` (${staff.name.split(" ")[0]})` : ""}
          </button>
        </div>
      </div>
      <nav className="nav" aria-label="Staff screens">
        {links
          .filter((link) => staff.can(link.need) && (!link.practiceOnly || staff.practice))
          .map((link) => (
            <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
      </nav>
      {children}
    </>
  );
}
