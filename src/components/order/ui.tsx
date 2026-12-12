/**
 * The shared pieces the ordering pages are built from: buttons, form fields,
 * notices and panels. The look of ordering lives here and in `globals.css`,
 * so it can be changed in one place.
 */

import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import { formatMoney } from "@/lib/pricing";

const focusRing = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy";
const innerFocusRing = "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-navy";

type ButtonLook = "primary" | "secondary" | "quiet" | "danger";

const buttonLooks: Record<ButtonLook, string> = {
  primary: "bg-navy text-white hover:bg-navy/85",
  secondary: "border border-navy bg-white text-navy hover:bg-sand",
  quiet: "text-navy underline underline-offset-4 hover:bg-sand",
  danger: "border border-danger bg-white text-danger hover:bg-danger/10",
};

interface ButtonStyle {
  look?: ButtonLook;
  compact?: boolean;
}

export function buttonClass(look: ButtonLook = "primary", extra = "", compact = false): string {
  const size = compact ? "min-h-11 text-base" : "min-h-12 text-lg";
  const padding = compact ? "px-2" : look === "quiet" ? "px-3" : "px-5";
  return `inline-flex cursor-pointer items-center justify-center gap-2 rounded-md py-2 text-center leading-tight disabled:cursor-not-allowed disabled:opacity-50 ${size} ${padding} ${buttonLooks[look]} ${focusRing} ${extra}`;
}

export function Button({ look = "primary", compact = false, className = "", type = "button", ...props }: ComponentProps<"button"> & ButtonStyle) {
  return <button type={type} className={buttonClass(look, className, compact)} {...props} />;
}

export function LinkButton({ look = "primary", compact = false, className = "", ...props }: ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={buttonClass(look, className, compact)} {...props} />;
}

/** A plain text link in the ordering pages. */
export const linkClass = `rounded-sm text-navy underline underline-offset-4 hover:no-underline ${focusRing}`;

/**
 * The frame every ordering page sits in. It is at least a screen tall, like
 * `Loading`, so the footer starts below the screen and does not jump when
 * the page fills in.
 */
export function OrderPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return <div className={`mx-auto min-h-[100svh] w-full px-4 pt-4 pb-8 wrap-anywhere sm:px-6 sm:py-10 ${narrow ? "max-w-2xl" : "max-w-6xl"}`}>{children}</div>;
}

export function PageTitle({ children, ...props }: ComponentProps<"h1">) {
  return (
    <h1 tabIndex={-1} className="text-2xl font-bold text-balance text-navy outline-none min-[380px]:text-3xl sm:text-4xl" {...props}>
      {children}
    </h1>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-navy/15 bg-white p-4 shadow-sm sm:p-6 ${className}`}>{children}</section>;
}

export function PanelTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-xl font-bold text-navy">
      {children}
    </h2>
  );
}

/** Small capital letters over a group of choices. */
export function Eyebrow({ children, id, className = "" }: { children: ReactNode; id?: string; className?: string }) {
  return (
    <p id={id} className={`text-sm font-bold uppercase tracking-widest text-navy ${className}`}>
      {children}
    </p>
  );
}

type Tone = "info" | "problem" | "good" | "warning";

const tones: Record<Tone, string> = {
  info: "border-navy/25 bg-sand text-charcoal",
  warning: "border-navy bg-white text-charcoal",
  problem: "border-danger bg-danger/10 text-danger",
  good: "border-success bg-success/10 text-success",
};

/** A boxed message. Problems are announced to screen readers straight away. */
export function Notice({ tone = "info", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === "problem" ? "alert" : tone === "good" ? "status" : undefined}
      className={`rounded-md border px-4 py-3 text-base leading-snug ${tones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

/** An amount of money in the heading type, with digits that do not jiggle as it changes. */
export function Money({ cents, className = "" }: { cents: number; className?: string }) {
  return <span className={`font-heading tabular-nums whitespace-nowrap ${className}`}>{formatMoney(cents)}</span>;
}

/** Typed text uses the heading type, like the prices, so numbers look the same everywhere. */
const inputClass = `block min-h-12 min-w-0 w-full max-w-full rounded-md border border-charcoal/40 bg-white px-3 py-2 font-heading text-base text-charcoal placeholder:text-charcoal/70 ${focusRing}`;

interface FieldProps extends Omit<ComponentProps<"input">, "onChange"> {
  label: string;
  hint?: ReactNode;
  problem?: string;
  onChange: (value: string) => void;
}

/** A labelled text box. */
export function Field({ label, hint, problem, onChange, className = "", ...props }: FieldProps) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : "", problem ? `${id}-problem` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <label htmlFor={id} className="block text-base font-bold">
        {label}
      </label>
      <input
        id={id}
        className={`mt-1 ${inputClass} ${problem ? "border-danger" : ""}`}
        aria-describedby={describedBy}
        aria-invalid={problem ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-base text-charcoal/75">
          {hint}
        </p>
      )}
      {problem && (
        <p id={`${id}-problem`} className="mt-1 text-base text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

interface SelectProps extends Omit<ComponentProps<"select">, "onChange"> {
  label: string;
  hint?: string;
  onChange: (value: string) => void;
}

/** A labelled drop-down list. */
export function SelectField({ label, hint, onChange, className = "", children, ...props }: SelectProps) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <label htmlFor={id} className="block text-base font-bold">
        {label}
      </label>
      <select
        id={id}
        className={`mt-1 ${inputClass}`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      >
        {children}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-base text-charcoal/75">
          {hint}
        </p>
      )}
    </div>
  );
}

interface ChoiceProps {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

/** A big tappable tile around a radio button or tick box. */
export function Choice({ type, name, checked, onChange, disabled, children, className = "" }: ChoiceProps) {
  return (
    <label
      className={`relative flex min-h-12 min-w-0 items-center rounded-md border px-3 py-2 leading-tight ${
        checked ? "border-navy bg-navy text-white" : "border-navy/30 bg-white text-charcoal"
      } ${disabled ? "cursor-not-allowed opacity-50" : checked ? "cursor-pointer" : "cursor-pointer hover:bg-sand"} ${innerFocusRing} ${className}`}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/** A tick box with its words beside it. */
export function Tick({
  checked,
  onChange,
  disabled,
  children,
  className = "",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex min-h-12 items-center gap-3 py-1 ${disabled ? "cursor-not-allowed text-charcoal/50" : "cursor-pointer"} ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className={`size-6 shrink-0 rounded accent-navy ${focusRing}`}
      />
      <span className="min-w-0 flex-1 leading-tight">{children}</span>
    </label>
  );
}

/** Minus and plus buttons around a number. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 20,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** What is being counted, for screen readers: "Large Pie". */
  label: string;
}) {
  const round = `flex size-11 cursor-pointer items-center justify-center rounded-full border border-navy bg-white font-heading text-xl leading-none text-navy hover:bg-sand disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
  return (
    <div className="inline-flex shrink-0 items-center gap-1" role="group" aria-label={`How many: ${label}`}>
      <button type="button" className={round} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`One fewer ${label}`}>
        <span aria-hidden>&minus;</span>
      </button>
      <span className="w-9 text-center font-heading text-xl tabular-nums" aria-live="polite">
        <span className="sr-only">Quantity </span>
        {value}
      </span>
      <button type="button" className={round} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`One more ${label}`}>
        <span aria-hidden>+</span>
      </button>
    </div>
  );
}

/** Keep the quantity controls and price visible while choosing toppings. */
export function BuilderActions({
  children,
  editing,
  blocked,
  cents,
  warning,
}: {
  children: ReactNode;
  editing: boolean;
  blocked: boolean;
  cents: number;
  warning?: ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-navy/20 bg-cream px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
      {warning}
      <div className="flex items-center justify-between gap-3">
        {children}
        <Button type="submit" className="min-w-0 flex-1 flex-col gap-y-0 max-sm:px-2 min-[420px]:flex-row min-[420px]:justify-evenly sm:max-w-xs" disabled={blocked}>
          <span>{editing ? "Save changes" : "Add to order"}</span>
          <Money cents={cents} className="font-bold" />
        </Button>
      </div>
    </div>
  );
}

/** A number or price inside a sentence, in the heading type so the digits read clearly. */
export function Figure({ children }: { children: ReactNode }) {
  return <span className="font-heading text-[0.9em] tabular-nums">{children}</span>;
}

/** Shown while a page is finding out what it needs from the server. */
export function Loading({ children = "Loading…" }: { children?: ReactNode }) {
  return (
    <p className="flex min-h-[100svh] items-start justify-center pt-[25vh] text-xl italic text-charcoal/70" role="status">
      {children}
    </p>
  );
}
