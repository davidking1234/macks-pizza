/** Turns opening hours into the lines shown on the website. */

import type { OpenHours } from "./settings";

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "11:30am" */
export function formatHour(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

export function formatHours(hours: OpenHours | null): string {
  return hours ? `${formatHour(hours.open)} – ${formatHour(hours.close)}` : "Closed";
}

export interface HoursLine {
  /** "Monday – Thursday", "Friday", "Saturday & Sunday" */
  days: string;
  hours: string;
}

/**
 * The week as short lines, Monday first, with neighbouring days that keep
 * the same hours joined together.
 */
export function hoursLines(weekly: (OpenHours | null)[]): HoursLine[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const lines: { from: number; to: number; count: number; hours: string }[] = [];
  for (const day of order) {
    const hours = formatHours(weekly[day] ?? null);
    const last = lines.at(-1);
    if (last && last.hours === hours) {
      last.to = day;
      last.count += 1;
    } else {
      lines.push({ from: day, to: day, count: 1, hours });
    }
  }
  return lines.map((line) => ({
    days:
      line.count === 7
        ? "Every day"
        : line.count === 1
          ? dayNames[line.from]
          : line.count === 2
            ? `${dayNames[line.from]} & ${dayNames[line.to]}`
            : `${dayNames[line.from]} – ${dayNames[line.to]}`,
    hours: line.hours,
  }));
}
