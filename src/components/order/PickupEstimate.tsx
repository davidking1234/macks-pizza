"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { api, problemMessage } from "@/lib/api";
import type { PickupDay, PickupTimes } from "@/lib/customer-api";
import { formatClock, formatDayShort } from "@/lib/time";

type Result = { pies: number; round: number; times?: PickupTimes; problem?: string };

/** Use the shop's clock and scheduler even while browsing. Never carry an estimate across a cart change. */
export function usePickupTimes(pies: number | null, round = 0, onUpdate?: (times: PickupTimes) => void) {
  const notify = useEffectEvent((times: PickupTimes) => onUpdate?.(times));
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (pies === null) return;
    let current = true;
    let fetching = false;
    async function refresh() {
      if (pies === null || fetching || document.hidden) return;
      fetching = true;
      try {
        const times = await api<PickupTimes>(`/api/order/times?pies=${pies}`, undefined, undefined, AbortSignal.timeout(12_000));
        if (!Array.isArray(times.days)) throw new Error("We couldn’t check pickup times. Please try again.");
        if (current) {
          setResult({ pies, round, times });
          notify(times);
        }
      } catch (error) {
        if (current) setResult({ pies, round, problem: problemMessage(error) });
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 45_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pies, round]);
  return result && result.pies === pies && result.round === round ? result : undefined;
}

/** Checkout authorizes a window. Cancellations can free an earlier minute in it. */
export function pickupWindowLabel(block: number, day: PickupDay) {
  const start = Math.max(block, day.earliestMinute ?? block);
  const end = Math.min(block + 4, day.lastMinute ?? block + 4);
  if (start === end) return formatClock(start);
  return `${formatClock(start).replace(/ [AP]M$/, "")}–${formatClock(end)}`;
}

export function estimate(times: PickupTimes): string {
  if (!times.open) return times.message ?? "Online ordering is paused. Please call us.";
  const day = times.days.find((entry) => entry.blocks.length > 0);
  if (!day) return "No pickup times available. Please call us.";
  const first = day.firstMinute ?? day.blocks[0];
  if (day !== times.days[0]) return `Next pickup · ${formatDayShort(day.date)} at ${formatClock(first)}`;
  const wait = times.now === undefined ? undefined : first - times.now;
  return `Estimated pickup · ${formatClock(first)}${wait !== undefined && wait > 0 ? ` (about ${wait} min)` : ""}`;
}
