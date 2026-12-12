"use client";

/** Choosing the pickup day and time from what the kitchen has room for. */

import type { PickupDay, PickupTimes } from "@/lib/customer-api";
import { pickupWindowLabel } from "./PickupEstimate";
import { Choice, Notice, SelectField } from "./ui";

const reasons: Record<NonNullable<PickupDay["reason"]>, string> = {
  closed: "Closed",
  full: "Fully booked",
  over: "Too late for today",
};

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** "Sunday" */
const formatWeekday = (day: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(noon(day));
/** "Fri, Jul 9" */
const formatDate = (day: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(noon(day));

/** "Jul 11" */
const formatMonthDay = (day: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(noon(day));

/** The day that is chosen: the one asked for if it still has times, else the first that does. */
export function chosenDay(times: PickupTimes, date: string | undefined): PickupDay | undefined {
  const open = times.days.filter((day) => day.blocks.length > 0);
  return open.find((day) => day.date === date) ?? open[0];
}

interface Props {
  times: PickupTimes;
  date: string | undefined;
  block: number | undefined;
  onChange: (date: string, block: number | undefined) => void;
}

export default function PickupPicker({ times, date, block, onChange }: Props) {
  const day = chosenDay(times, date);
  if (!times.open || !day) {
    return <Notice tone="warning">{times.message ?? "There are no pickup times left in the next few days. Please call us to order."}</Notice>;
  }
  const firstBlock = day.blocks[0];
  const chosenBlock = block !== undefined && day.blocks.includes(block) ? block : undefined;

  return (
    <div>
      <fieldset>
        <legend className="text-base font-bold">Day</legend>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {times.days.map((entry, index) => (
            <Choice
              key={entry.date}
              type="radio"
              name="pickup-day"
              checked={entry.date === day.date}
              disabled={entry.blocks.length === 0}
              onChange={() => onChange(entry.date, undefined)}
              className="min-w-0 flex-col items-start justify-center gap-0 px-2 leading-tight"
            >
              <span className="font-bold">{index === 0 ? "Today" : index === 1 ? "Tomorrow" : formatWeekday(entry.date)}</span>
              <span className="text-base opacity-85">{entry.reason ? reasons[entry.reason] : index < 2 ? formatDate(entry.date) : formatMonthDay(entry.date)}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        className="mt-4 min-h-12 w-full cursor-pointer rounded-md border border-navy bg-sand px-3 py-2 font-bold text-balance text-navy hover:bg-cream"
        onClick={() => onChange(day.date, firstBlock)}
      >
        First available · <span className="whitespace-nowrap">{pickupWindowLabel(firstBlock, day)}</span>
      </button>
      <SelectField
        className="mt-4"
        label="Time"
        value={chosenBlock === undefined ? "" : String(chosenBlock)}
        onChange={(value) => onChange(day.date, value === "" ? undefined : Number(value))}
        hint="Choose a pickup window. We’ll confirm your exact time and pickup number when you order."
      >
        <option value="">Choose a time</option>
        {day.blocks.map((entry) => (
          <option key={entry} value={entry}>
            {pickupWindowLabel(entry, day)}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
