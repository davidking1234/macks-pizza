"use client";

/**
 * `/account`: sign in or create an account, then see past and coming orders,
 * order the same again, and change name, phone or password. Accounts are
 * optional. Guests can always check out without one.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { api, problemMessage } from "@/lib/api";
import { groupSame, orderAgain } from "@/lib/cart";
import { describeItem } from "@/lib/describe";
import type { Account, CustomerInfo, CustomerOrder, OrderConfig, PickupTimes } from "@/lib/customer-api";
import { isComing } from "@/lib/order-status";
import { formatTime } from "@/lib/pickup-times";
import { formatMoney } from "@/lib/pricing";
import { tableName } from "@/lib/tables";
import { formatClock, formatDay, restaurantTime } from "@/lib/time";
import { saveCart } from "./cart-store";
import { Button, Choice, Field, Figure, linkClass, LinkButton, Loading, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle } from "./ui";

/**
 * Today's date at the restaurant, to tell coming orders from past ones. The
 * pickup times list starts with today (and follows the practice clock); if it
 * cannot be had, this device's clock is used.
 */
async function restaurantToday(): Promise<string> {
  const fallback = restaurantTime(new Date()).date;
  try {
    const times = await api<PickupTimes>("/api/order/times?pies=1");
    return times.days[0]?.date ?? fallback;
  } catch {
    return fallback;
  }
}

/** Asks for the email address and sends a link for choosing a new password. */
function Forgot({ email: startEmail, onBack }: { email: string; onBack: () => void }) {
  const [email, setEmail] = useState(startEmail);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setProblem("");
    try {
      await api("/api/account/reset", { email });
      setSent(true);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <OrderPage narrow>
      <PageTitle>Forgot Your Password?</PageTitle>
      <Panel className="mt-6">
        {sent ? (
          <Notice>
            <p className="font-bold">Check your email.</p>
            <p className="mt-1">
              If there is an account for {email.trim()}, we have sent it a link for choosing a new password. The link works for one hour.
            </p>
          </Notice>
        ) : (
          <form className="space-y-4" onSubmit={submit} noValidate>
            <p>Enter the email address of your account and we will send you a link for choosing a new password.</p>
            <Field label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
            {problem && <Notice tone="problem">{problem}</Notice>}
            <Button type="submit" className="w-full" disabled={sending}>
              {sending ? "One moment…" : "Email me a link"}
            </Button>
          </form>
        )}
      </Panel>
      <p className="mt-6">
        <Button look="secondary" onClick={onBack}>
          Back to sign in
        </Button>
      </p>
    </OrderPage>
  );
}

/** Where the emailed link leads: choose the new password, and be signed in. */
function NewPassword({ token, onDone }: { token: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (password.length < 8) {
      setProblem("Passwords need at least 8 characters.");
      return;
    }
    setSending(true);
    setProblem("");
    try {
      await api("/api/account/reset", { token, password });
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <OrderPage narrow>
      <PageTitle>Choose a New Password</PageTitle>
      <Panel className="mt-6">
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword} hint="At least 8 characters." />
          {problem && <Notice tone="problem">{problem}</Notice>}
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? "One moment…" : "Save my new password"}
          </Button>
        </form>
      </Panel>
      <p className="mt-6">
        <Button look="secondary" onClick={onDone}>
          Back to sign in
        </Button>
      </p>
    </OrderPage>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [creating, setCreating] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");

  // Next.js keeps a page's form as it was after the customer leaves it. Never keep a typed password.
  useLayoutEffect(() => {
    return () => setForm((current) => ({ ...current, password: "" }));
  }, []);

  function choose(create: boolean) {
    setCreating(create);
    setProblem("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (creating && form.password.length < 8) {
      setProblem("Passwords need at least 8 characters.");
      return;
    }
    setSending(true);
    setProblem("");
    try {
      if (creating) {
        await api("/api/account/register", { name: form.name, email: form.email, phone: form.phone.trim() || undefined, password: form.password });
      } else {
        await api("/api/account/login", { email: form.email, password: form.password });
      }
      onDone();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setSending(false);
    }
  }

  if (forgot) return <Forgot email={form.email} onBack={() => setForgot(false)} />;

  return (
    <OrderPage narrow>
      <PageTitle>{creating ? "Create an Account" : "Sign In"}</PageTitle>
      <p className="mt-2 text-xl">
        An account keeps your details and past orders so ordering again is quick. You do not need one to order.
      </p>
      <Panel className="mt-6">
        <fieldset>
          <legend className="sr-only">Sign in or create an account</legend>
          <div className="grid grid-cols-2 gap-2">
            <Choice type="radio" name="account-mode" checked={!creating} onChange={() => choose(false)} className="justify-center text-center">
              I have an account
            </Choice>
            <Choice type="radio" name="account-mode" checked={creating} onChange={() => choose(true)} className="justify-center text-center">
              I am new
            </Choice>
          </div>
        </fieldset>
        <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
          {creating && <Field label="Name" autoComplete="name" maxLength={60} value={form.name} onChange={(name) => setForm({ ...form, name })} />}
          <Field label="Email" type="email" inputMode="email" autoComplete="email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
          {creating && (
            <Field label="Phone (optional)" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
          )}
          <Field
            label="Password"
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            value={form.password}
            onChange={(password) => setForm({ ...form, password })}
            hint={creating ? "At least 8 characters." : undefined}
          />
          {problem && <Notice tone="problem">{problem}</Notice>}
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? "One moment…" : creating ? "Create my account" : "Sign in"}
          </Button>
          {!creating && (
            <p className="text-center">
              <button type="button" className={`cursor-pointer ${linkClass}`} onClick={() => setForgot(true)}>
                Forgot your password?
              </button>
            </p>
          )}
        </form>
      </Panel>
      <p className="mt-6">
        <LinkButton href="/order" look="secondary">
          Order without an account
        </LinkButton>
      </p>
    </OrderPage>
  );
}

function OrderCard({ order, onAgain, onChanged }: { order: CustomerOrder; onAgain: (order: CustomerOrder) => void; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [problem, setProblem] = useState("");
  const cancelled = order.status === "cancelled";
  const where = order.kind === "pickup" ? "Pickup" : order.kind === "dineIn" ? tableName(order.table) : "Counter";

  async function cancel() {
    setCancelling(true);
    setProblem("");
    try {
      await api(`/api/order/${order.code}`, { action: "cancel" });
      setConfirming(false);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setCancelling(false);
      onChanged();
    }
  }

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-bold leading-tight">
          {formatDay(order.date)}
          {order.kind === "pickup" ? `, pickup number ${formatTime(order.time)}` : ` at ${formatClock(order.time)}`}
        </p>
        <Money cents={order.total} className="font-bold" />
      </div>
      <p className="mt-1 text-base text-charcoal/75">
        {where} · Order {order.code}
        {cancelled && (
          <>
            {" · "}
            <strong className="text-danger">Cancelled{order.refunded > 0 ? `, ${formatMoney(order.refunded)} refunded` : ""}</strong>
          </>
        )}
      </p>
      <ul className="mt-2 text-base leading-snug">
        {groupSame(order.items).map((entry, index) => (
          <li key={index}>{describeItem(entry.item)}</li>
        ))}
      </ul>
      {problem && (
        <Notice tone="problem" className="mt-3">
          {problem}
        </Notice>
      )}
      {confirming ? (
        <div className="mt-3 rounded-md border border-navy/25 bg-sand p-3">
          <p className="font-bold">Cancel this order?</p>
          <p>{order.paid ? `We will refund ${formatMoney(order.total - order.refunded)} to your card.` : "Nothing has been charged."}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button look="danger" className="min-h-11 text-base" disabled={cancelling} onClick={() => void cancel()}>
              {cancelling ? "Cancelling…" : "Yes, cancel my order"}
            </Button>
            <Button look="secondary" className="min-h-11 text-base" disabled={cancelling} onClick={() => setConfirming(false)}>
              Keep my order
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <LinkButton href={`/order/${order.code}`} look="secondary" className="min-h-11 text-base" aria-label={`See order ${order.code}`}>
            See order
          </LinkButton>
          <Button look="secondary" className="min-h-11 text-base" onClick={() => onAgain(order)} aria-label={`Order again: order ${order.code}`}>
            Order again
          </Button>
          {order.canCancel && (
            <Button look="danger" className="min-h-11 text-base" onClick={() => setConfirming(true)} aria-label={`Cancel order ${order.code}`}>
              Cancel
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function Details({ customer, onSaved }: { customer: CustomerInfo; onSaved: () => void }) {
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [details, setDetails] = useState<{ tone: "good" | "problem"; text: string } | null>(null);
  const [password, setPassword] = useState<{ tone: "good" | "problem"; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  // As above: typed passwords are forgotten when the customer leaves the page.
  useLayoutEffect(() => {
    return () => setPasswords({ current: "", next: "" });
  }, []);

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    try {
      await api("/api/account", { name, phone: phone.trim() });
      setDetails({ tone: "good", text: "Saved." });
      onSaved();
    } catch (error) {
      setDetails({ tone: "problem", text: problemMessage(error) });
    } finally {
      setSending(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (passwords.next.length < 8) {
      setPassword({ tone: "problem", text: "Passwords need at least 8 characters." });
      return;
    }
    setSending(true);
    try {
      await api("/api/account", { currentPassword: passwords.current, newPassword: passwords.next });
      setPasswords({ current: "", next: "" });
      setPassword({ tone: "good", text: "Your password has been changed." });
    } catch (error) {
      setPassword({ tone: "problem", text: problemMessage(error) });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Panel>
        <PanelTitle>Your details</PanelTitle>
        <form className="mt-3 space-y-4" onSubmit={saveDetails} noValidate>
          <Field label="Name" autoComplete="name" maxLength={60} value={name} onChange={setName} />
          <Field label="Phone (optional)" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={setPhone} />
          <p className="text-base text-charcoal/75">
            Email: <Figure>{customer.email}</Figure>
          </p>
          {details && <Notice tone={details.tone}>{details.text}</Notice>}
          <Button type="submit" look="secondary" disabled={sending}>
            Save details
          </Button>
        </form>
      </Panel>
      <Panel>
        <PanelTitle>Change password</PanelTitle>
        <form className="mt-3 space-y-4" onSubmit={savePassword} noValidate>
          <Field
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={passwords.current}
            onChange={(current) => setPasswords({ ...passwords, current })}
          />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            value={passwords.next}
            onChange={(next) => setPasswords({ ...passwords, next })}
            hint="At least 8 characters."
          />
          {password && <Notice tone={password.tone}>{password.text}</Notice>}
          <Button type="submit" look="secondary" disabled={sending}>
            Change password
          </Button>
        </form>
      </Panel>
    </div>
  );
}

const noChange = () => () => {};

export default function AccountPage() {
  const router = useRouter();
  // The secret from an emailed "choose a new password" link, read from the address in the browser.
  const resetToken = useSyncExternalStore(
    noChange,
    () => new URLSearchParams(window.location.search).get("reset") ?? "",
    () => "",
  );
  const [account, setAccount] = useState<(Account & { today: string }) | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([api<Account>("/api/account"), restaurantToday()])
      .then(([data, today]) => {
        setAccount({ ...data, today });
        setProblem("");
      })
      .catch((error) => setProblem(problemMessage(error)));
  }, []);
  useEffect(load, [load]);

  async function signOut() {
    setBusy(true);
    try {
      await api("/api/account/logout", {});
      setAccount({ customer: null, orders: [], today: "" });
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  /** Puts an earlier order's items in the pickup cart, leaving out what cannot be ordered now. */
  async function again(order: CustomerOrder) {
    setBusy(true);
    setProblem("");
    try {
      const config = await api<OrderConfig>("/api/order/config");
      const { lines, skipped } = orderAgain(
        order.items.map((entry) => entry.item),
        "pickup",
        config.soldOut,
        config.maxPies,
      );
      if (lines.length === 0) {
        setProblem("Sorry, nothing from that order can be ordered online right now.");
        return;
      }
      saveCart("pickup", lines);
      router.push(`/order?again=${skipped > 0 ? "some" : "all"}`);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (resetToken) {
    return (
      <NewPassword
        token={resetToken}
        onDone={() => {
          // Take the link's secret out of the address, then show the account (or the sign-in form).
          router.replace("/account");
          load();
        }}
      />
    );
  }
  if (!account) {
    if (!problem) return <Loading />;
    return (
      <OrderPage narrow>
        <PageTitle>My Account</PageTitle>
        <Notice tone="problem" className="mt-6">
          {problem}
        </Notice>
        <Button className="mt-4" onClick={load}>
          Try again
        </Button>
      </OrderPage>
    );
  }
  if (!account.customer) return <SignIn onDone={load} />;

  const coming = account.orders.filter((order) => isComing(order, account.today));
  const past = account.orders.filter((order) => !isComing(order, account.today));
  const list = (orders: CustomerOrder[]) => (
    <ul className="mt-3 divide-y divide-navy/15">
      {orders.map((order) => (
        <OrderCard key={order.code} order={order} onAgain={(entry) => void again(entry)} onChanged={load} />
      ))}
    </ul>
  );

  return (
    <OrderPage>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <PageTitle>My Account</PageTitle>
          <p className="mt-2 text-xl">Hello, {account.customer.name}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/order">Order for pickup</LinkButton>
          <Button look="secondary" disabled={busy} onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>

      {problem && (
        <Notice tone="problem" className="mt-6">
          {problem}
        </Notice>
      )}

      <div className="mt-6 space-y-5" aria-busy={busy}>
        {coming.length > 0 && (
          <Panel>
            <PanelTitle>Coming up</PanelTitle>
            {list(coming)}
          </Panel>
        )}
        <Panel>
          <PanelTitle>{coming.length > 0 ? "Past orders" : "Your orders"}</PanelTitle>
          {past.length > 0 ? (
            list(past)
          ) : (
            <p className="mt-3 text-charcoal/75">
              {coming.length > 0 ? "No past orders yet." : "No orders yet. Orders you place while signed in show up here."}{" "}
              <Link href="/order" className={linkClass}>
                Order for pickup
              </Link>
            </p>
          )}
        </Panel>
        <Details key={`${account.customer.name}|${account.customer.phone ?? ""}`} customer={account.customer} onSaved={load} />
      </div>
    </OrderPage>
  );
}
