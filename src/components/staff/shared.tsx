"use client";

/** Small pieces the staff screens share. */

import { useEffect, useState, type ReactNode } from "react";
import { api, problemMessage } from "@/lib/api";
import { RESTAURANT_TIME_ZONE } from "@/lib/time";
import { keepSeen, lastSeen } from "./seen";

export interface RestaurantNow {
  date: string;
  minutes: number;
  pretend: boolean;
}

/**
 * What day and time it is at the restaurant (the practice clock on the practice site).
 * Null while loading the first time; after that the last answer is used until the new one arrives.
 */
export function useRestaurantNow(): RestaurantNow | null {
  const [now, setNow] = useState<RestaurantNow | null>(() => lastSeen<RestaurantNow>("now"));
  useEffect(() => {
    let alive = true;
    api<{ now: RestaurantNow }>("/api/staff/me")
      .then((data) => alive && setNow(keepSeen("now", data.now)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return now;
}

/**
 * The words to show for a failed request. When the sign-in has ended, the
 * sign-in form comes back instead.
 */
export function explain(error: unknown, reload: () => void): string {
  if ((error as { status?: number }).status === 401) reload();
  return problemMessage(error);
}

const stamp = new Intl.DateTimeFormat("en-US", {
  timeZone: RESTAURANT_TIME_ZONE,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "Dec 9, 3:42 PM" at the restaurant, from a moment the server sent. */
export function formatStamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : stamp.format(date);
}

export const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Weekdays in the order staff read a week: Monday first. The numbers index the settings (0 is Sunday). */
export const weekOrder = [1, 2, 3, 4, 5, 6, 0];

/** A whole number typed into a box, or a message that says which box to fix. */
export function wholeNumber(text: string, label: string): number {
  const value = text.trim();
  if (!/^\d+$/.test(value)) throw new Error(`${label}: please type a whole number.`);
  return Number(value);
}

/** "Are you sure?" shown in place, with the two answers as buttons. */
export function Confirm({
  question,
  yes,
  no = "No, go back",
  busy,
  onYes,
  onNo,
}: {
  question: ReactNode;
  yes: string;
  no?: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="confirm" role="group" aria-label="Please confirm">
      <span>{question}</span>
      <span className="actions">
        <button type="button" className="btn danger" disabled={busy} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onNo}>
          {no}
        </button>
      </span>
    </div>
  );
}
