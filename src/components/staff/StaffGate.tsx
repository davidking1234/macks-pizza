"use client";

/**
 * Wraps all the staff screens, from the staff layout. It finds out who is
 * signed in, shows the sign-in form when nobody is, and gives the screens
 * inside it the person's name and role through `useStaff()`.
 *
 * It lives in the layout so it asks once, not on every screen: going from one
 * screen to another must not blank the page while it asks again.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, problemMessage } from "@/lib/api";
import { PRACTICE_LOGIN } from "@/lib/practice-login";
import { addDays } from "@/lib/time";
import { forgetSeen, keepSeen, warmUp } from "./seen";
import { chapters } from "./tour/chapters";
import { TourProvider, useDialogFocus, useTour } from "./tour/Tour";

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
  now: { date: string; minutes: number; pretend: boolean };
}

const StaffContext = createContext<StaffInfo | null>(null);

export function useStaff(): StaffInfo {
  const staff = useContext(StaffContext);
  if (!staff) throw new Error("useStaff must be used inside StaffGate");
  return staff;
}

/** How long the answer to "who is signed in?" is trusted before a change of screen asks again, quietly. */
const RECHECK_MS = 60_000;

/** There is one gate on the page, so what it last asked and heard is kept here. */
const asked = { at: 0, who: "" };

function whoIs(me: Me | null): string {
  return me?.user ? `${me.user.username}:${me.user.role}` : "";
}

function sameMe(a: Me | null, b: Me): boolean {
  return a !== null && a.practice === b.practice && JSON.stringify(a.user) === JSON.stringify(b.user);
}

/** How long after the first screen is up the others are loaded behind it. */
const WARM_UP_AFTER_MS = 1500;

/** What each screen this person can open asks for first. The addresses must match the screens' own. */
function firstLooks(me: Me): string[] {
  if (!me.user || me.user.mustChangePassword) return [];
  const today = me.now.date;
  const paths = [`/api/staff/orders?date=${today}`, "/api/staff/settings", "/api/staff/emails"];
  if (me.user.role === "admin") paths.push(`/api/staff/reports?from=${addDays(today, -6)}&to=${today}`, "/api/staff/tables", "/api/staff/logins");
  if (me.practice) paths.push("/api/practice");
  return paths;
}

export default function StaffGate({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState("");
  /** True from signing in on the form until the person has chosen the tour or the board. */
  const [greet, setGreet] = useState(false);
  const pathname = usePathname();

  const reload = useCallback(() => {
    asked.at = Date.now();
    api<Me>("/api/staff/me")
      .then((data) => {
        // What the screens remembered belongs to one person in one role.
        const who = whoIs(data);
        if (who !== asked.who) forgetSeen();
        asked.who = who;
        keepSeen("now", data.now);
        // Keep the same object when nothing changed, so the screens are not drawn again for nothing.
        setMe((before) => (sameMe(before, data) ? before : data));
        setProblem("");
      })
      .catch((error) => setProblem(problemMessage(error)));
  }, []);
  useEffect(reload, [reload]);

  // A role taken away, or a sign-in ended elsewhere, is noticed on the next change of screen.
  useEffect(() => {
    if (Date.now() - asked.at > RECHECK_MS) reload();
  }, [pathname, reload]);

  // Once the person's own screen is up, load the others behind it.
  useEffect(() => {
    if (!me?.user) return;
    const timer = window.setTimeout(() => void warmUp(firstLooks(me)), WARM_UP_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [me]);

  const user = me?.user ?? null;
  const practice = me?.practice ?? false;
  const staff = useMemo<StaffInfo | null>(
    () => user && { ...user, practice, can: (role) => rank[user.role] >= rank[role], reload },
    [user, practice, reload],
  );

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
  if (!me) {
    // The bar is drawn before the answer comes, so the page does not jump when it does.
    return (
      <>
        <div className="bar">
          <span className="brand">Mack&apos;s order board</span>
        </div>
        <div className="nav" aria-hidden="true">
          <a>&nbsp;</a>
        </div>
        <div className="page muted">Loading…</div>
      </>
    );
  }
  if (!user || !staff) {
    return (
      <SignIn
        practice={me.practice}
        onDone={() => {
          setGreet(true);
          reload();
        }}
      />
    );
  }
  if (user.mustChangePassword) return <NewPassword name={user.name} onDone={reload} />;

  // The key starts every screen afresh when the person or the role changes,
  // including the screens Next keeps hidden to come back to.
  return (
    <StaffContext.Provider value={staff}>
      <TourProvider practice={me.practice}>
        <Fragment key={whoIs(me)}>{children}</Fragment>
        {greet && me.practice && <Welcome name={user.name} onDone={() => setGreet(false)} />}
      </TourProvider>
    </StaffContext.Provider>
  );
}

/** Shows a screen only to people whose role is at least `role`. Everyone else is told who to ask. */
export function Needs({ role, children }: { role: Role; children: ReactNode }) {
  const staff = useStaff();
  if (staff.can(role)) return children;
  return (
    <StaffFrame>
      <div className="page">
        <div className="inner card">
          <h2>{role === "admin" ? "Admins only" : "Managers and admins only"}</h2>
          <p className="help">
            You are signed in as {staff.name} ({roleNames[staff.role].toLowerCase()}). Ask an admin if you need this screen.
          </p>
          <Link className="btn" href="/staff">
            Back to the board
          </Link>
        </div>
      </div>
    </StaffFrame>
  );
}

function SignIn({ practice, onDone }: { practice: boolean; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(name: string, word: string) {
    setBusy(true);
    setProblem("");
    try {
      await api("/api/staff/login", { username: name, password: word });
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void signIn(username, password);
  }

  return (
    <div className="signin">
      <form className="card" onSubmit={submit}>
        <h1>
          Mack&apos;s staff {practice && <span className="practice">PRACTICE</span>}
        </h1>
        <p className="help muted">Sign in to see the order board.</p>
        {practice && (
          <div className="practice-hint">
            <p>
              This is the practice site. Everything on it is pretend, and everyone trying it out uses the same sign-in: name <b>{PRACTICE_LOGIN.username}</b>,
              password <b>{PRACTICE_LOGIN.password}</b>.
            </p>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void signIn(PRACTICE_LOGIN.username, PRACTICE_LOGIN.password)}>
              Sign in to the practice site
            </button>
          </div>
        )}
        <label className="field">
          Sign-in name
          <input className="input" value={username} onChange={(event) => setUsername(event.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
        </label>
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className={practice ? "btn" : "btn primary"} disabled={busy}>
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

/** The choice offered straight after signing in on the practice site. */
function Welcome({ name, onDone }: { name: string; onDone: () => void }) {
  const tour = useTour();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"" | "tour" | "on" | "friday">("");
  const [problem, setProblem] = useState("");
  const first = name.split(" ")[0];
  // A tour this person began earlier and did not finish.
  const begun = tour.place ?? tour.paused;
  useDialogFocus(box);

  async function begin(what: "tour" | "on" | "friday") {
    setBusy(what);
    setProblem("");
    try {
      if (what === "tour") {
        await tour.start(0);
        router.push("/staff");
      } else if (what === "on") await tour.resume();
      else {
        tour.stop();
        await tour.busyFriday();
        router.push("/staff");
      }
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
      setBusy("");
    }
  }

  const fromTheStart = (
    <button type="button" className={`choice${begun ? "" : " main"}`} disabled={busy !== ""} onClick={() => void begin("tour")} key="tour">
      <b>{busy === "tour" ? "Setting up a pretend Friday night…" : begun ? "Start the tour again from the beginning" : tour.finished.length > 0 ? "Take the tour again" : "Take the tour"}</b>
      About twenty minutes, hands on, or a chapter at a time: take a phone order, bake it, change it, slow the website down, change the settings.
    </button>
  );

  return (
    <div className="tour-scrim">
      <div className="tour-welcome card" role="dialog" aria-modal="true" aria-label="Welcome" ref={box}>
        <h1>Welcome{name === PRACTICE_LOGIN.name ? "" : `, ${first}`}</h1>
        <p>
          This is the practice copy of the Mack&apos;s ordering system. Every order on it is made up and no real money moves, so you cannot break
          anything.
        </p>
        <div className="choices">
          {begun && (
            <button type="button" className="choice main" disabled={busy !== ""} onClick={() => void begin("on")}>
              <b>{busy === "on" ? "Finding your place…" : "Carry on with the tour"}</b>
              Pick up where you left off, in chapter {begun.chapter + 1}: {chapters[begun.chapter].title}.
            </button>
          )}
          {fromTheStart}
          <button type="button" className="choice" disabled={busy !== ""} onClick={() => void begin("friday")}>
            <b>{busy === "friday" ? "Starting a busy Friday…" : "Start a busy Friday night"}</b>
            No tour: pretend orders keep arriving by themselves, and you are the kitchen.
          </button>
          <button
            type="button"
            className="choice"
            disabled={busy !== ""}
            onClick={() => {
              tour.stop();
              onDone();
            }}
          >
            <b>Go straight to the board</b>
            Look around on your own, with the site just as the last person left it.
          </button>
        </div>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <p className="help">
          You can start the tour, or pick it up again, whenever you like from <b>Tour</b> in the top row.
        </p>
      </div>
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
  { href: "/staff/tour", label: "Tour", need: "employee", practiceOnly: true },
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
