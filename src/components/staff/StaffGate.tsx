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
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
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
  // Safari can pan the layout viewport when its keyboard opens. Fit the
  // staff surface to the visible area without interfering with pinch zoom.
  useEffect(() => {
    const screen = document.querySelector<HTMLElement>(".staff");
    const viewport = window.visualViewport;
    if (!screen || !viewport) return;
    function fit() {
      if (!viewport || !screen || viewport.scale !== 1) return;
      screen.style.setProperty("--staff-height", viewport.height + "px");
      screen.style.setProperty("--staff-offset", viewport.offsetTop + "px");
      screen.classList.toggle("short-screen", viewport.height < 430);
    }
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);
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
          <h1>Mack&apos;s order board</h1>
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
      <TourProvider practice={me.practice} hold={greet && me.practice}>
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
  // On the practice site the shared sign-in is filled in already, so there is one thing to press.
  const [username, setUsername] = useState(practice ? PRACTICE_LOGIN.username : "");
  const [password, setPassword] = useState(practice ? PRACTICE_LOGIN.password : "");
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
          Mack&apos;s order board {practice && <span className="practice">PRACTICE</span>}
        </h1>
        {practice ? (
          <p className="practice-hint">
            This is the practice site, and everything on it is pretend. The practice username (<b>{PRACTICE_LOGIN.username}</b>) and password (
            <b>{PRACTICE_LOGIN.password}</b>) are already filled in. Just press <b>Sign in</b>.
          </p>
        ) : (
          <p className="help muted">Sign in to see the order board.</p>
        )}
        <label className="field">
          Username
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
          The temporary password you were given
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

type Way = "on" | "tour" | "friday" | "board";

/** The choice offered straight after signing in on the practice site: pick one, then Continue. */
function Welcome({ name, onDone }: { name: string; onDone: () => void }) {
  const tour = useTour();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  // A tour this person began earlier and did not finish.
  const begun = tour.place ?? tour.paused;
  const [way, setWay] = useState<Way>(begun ? "on" : "tour");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const first = name.split(" ")[0];
  useDialogFocus(box);

  const ways: { way: Way; title: string; about: string; busy: string }[] = [
    ...(begun
      ? [{ way: "on" as const, title: "Pick up where you left off", about: `Chapter ${begun.chapter + 1}: ${chapters[begun.chapter].title}.`, busy: "Finding your place…" }]
      : []),
    {
      way: "tour",
      title: begun ? "Start the tour over" : tour.finished.length > 0 ? "Take the tour again" : "Take the tour",
      about: "About 15 minutes. It shows you each button on a pretend Friday night, and can press it for you.",
      busy: "Setting up a pretend Friday night…",
    },
    { way: "friday", title: "Start a busy Friday night", about: "No tour. Pretend orders keep arriving by themselves, and you're the kitchen.", busy: "Starting a busy Friday…" },
    { way: "board", title: "Go straight to the board", about: "No tour. Look around on your own.", busy: "" },
  ];

  async function go(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      if (way === "tour") {
        await tour.start(0);
        router.push("/staff");
      } else if (way === "on") await tour.resume();
      else if (way === "friday") {
        tour.stop();
        await tour.busyFriday();
        router.push("/staff");
      } else tour.stop();
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
      setBusy(false);
    }
  }

  return (
    <div className="tour-scrim">
      <div className="tour-welcome card" role="dialog" aria-modal="true" aria-label="Welcome" ref={box}>
        <h1>Welcome{name === PRACTICE_LOGIN.name ? "" : `, ${first}`}</h1>
        <p>
          This is a practice copy of Mack&apos;s ordering system. Every order on it is made up and no real money moves, so you can&apos;t break
          anything.
        </p>
        <form onSubmit={go}>
          <fieldset className="choices" disabled={busy}>
            <legend>What would you like to do?</legend>
            {ways.map((one) => (
              <label key={one.way} className={`way${way === one.way ? " picked" : ""}`}>
                <input type="radio" name="way" value={one.way} checked={way === one.way} onChange={() => setWay(one.way)} />
                <span>
                  <b>{one.title}</b>
                  {one.about}
                </span>
              </label>
            ))}
          </fieldset>
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          <div className="welcome-go">
            <button className="btn primary" disabled={busy}>
              {busy ? ways.find((one) => one.way === way)?.busy || "Continue" : "Continue"}
            </button>
            <span className="help">
              The tour, and single chapters, are under <b>Tour</b>. On smaller screens, open <b>Menu</b> first.
            </span>
          </div>
        </form>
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

function watchWidth(update: () => void) {
  const query = window.matchMedia("(max-width: 1120px)");
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

// Guided lessons point at the actual tools, so keep them in view during a lesson.
export function useCompactStaff() {
  const narrow = useSyncExternalStore(watchWidth, () => window.matchMedia("(max-width: 1120px)").matches, () => false);
  const tour = useTour();
  return narrow && !tour.place;
}

export function StaffPanel({ label, title, children }: { label: ReactNode; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="panel-trigger" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog ref={dialog} className="staff-panel" aria-label={title}
        onClick={event => {
          const target = event.target as HTMLElement;
          if (target === event.currentTarget || target.closest("a, button")) dialog.current?.close();
        }}>
        <div className="panel-body">
          <div className="panel-heading">
            <h2>{title}</h2>
            <button type="button" className="btn">Close</button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}

/** The navy bar and the row of links at the top of every staff screen. */
export function StaffFrame({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  const staff = useStaff();
  const pathname = usePathname();

  async function switchRole(role: string) {
    await api("/api/staff/role", { role: role === staff.realRole ? null : role }).catch(() => {});
    staff.reload();
  }

  async function signOut() {
    await api("/api/staff/logout", {}).catch(() => {});
    staff.reload();
  }

  const compact = useCompactStaff();
  const tools = (
    <div className="tools">
      {staff.realRole !== "employee" && (
        <a className="site-link" href="/order" target="_blank" rel="noreferrer">
          Customer site
        </a>
      )}
      {staff.realRole !== "employee" && (
        <label className="viewas">
          View as
          <select aria-label="View as" value={staff.role} onChange={(event) => switchRole(event.target.value)}>
            {(["admin", "manager", "employee"] as Role[])
              .filter((role) => rank[role] <= rank[staff.realRole])
              .map((role) => (
                <option key={role} value={role}>
                  {roleNames[role]}
                </option>
              ))}
          </select>
        </label>
      )}
      <button type="button" onClick={signOut}>
        Sign out{staff.realRole === "employee" ? ` (${staff.name.split(" ")[0]})` : ""}
      </button>
    </div>
  );
  const navigation = (
    <nav className="nav" aria-label="Staff screens">
      {links
        .filter((link) => staff.can(link.need) && (!link.practiceOnly || staff.practice))
        .map((link) => (
          <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
            {link.label}
          </Link>
        ))}
    </nav>
  );
  return (
    <>
      <div className={compact ? "bar compact" : "bar"}>
        <Link className="brand" href="/staff" aria-label="Mack's order board">
          Mack&apos;s<span> order board</span>
        </Link>
        {staff.practice && <span className="practice">PRACTICE</span>}
        {bar}
        {compact ? (
          <StaffPanel title="Staff menu" label={<>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.7">
              <path d="M1 3h16M1 9h16M1 15h16" />
            </svg> Menu
          </>}>
            {navigation}
            {tools}
          </StaffPanel>
        ) : tools}
      </div>
      {!compact && navigation}
      {children}
    </>
  );
}
