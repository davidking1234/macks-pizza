"use client";

/** Choosing the pickup day and time from what the kitchen has room for. */

import type { PickupDay, PickupTimes } from "@/lib/customer-api";
import { formatClock, formatDayShort } from "@/lib/time";
import { Choice, Notice, SelectField } from "./ui";

const reasons: Record<NonNullable<PickupDay["reason"]>, string> = {
  closed: "Closed",
  full: "Fully booked",
  over: "Too late for today",
};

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
              className="flex-col items-start justify-center"
            >
              <span className="font-bold">{index === 0 ? "Today" : index === 1 ? "Tomorrow" : formatDayShort(entry.date)}</span>
              <span className="text-base opacity-85">{entry.reason ? reasons[entry.reason] : index < 2 ? formatDayShort(entry.date) : "Open"}</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <SelectField
        className="mt-4"
        label="Time"
        value={chosenBlock === undefined ? "" : String(chosenBlock)}
        onChange={(value) => onChange(day.date, value === "" ? undefined : Number(value))}
        hint="You get your exact pickup number when you place the order: choose 5:15 and it may be 5:16."
      >
        <option value="">Choose a time</option>
        {day.blocks.map((entry) => (
          <option key={entry} value={entry}>
            {formatClock(entry)}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
