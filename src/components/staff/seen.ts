/**
 * Remembers the last answer each staff screen got, for as long as the page
 * stays open. Coming back to a screen then shows what was there a moment ago
 * at once, while a fresh copy loads behind it, instead of "Loading…".
 *
 * Everything is forgotten when the person signs out or changes role (see
 * StaffGate), so nobody is shown what another sign-in loaded.
 */

const seen = new Map<string, unknown>();

export function lastSeen<T>(key: string): T | null {
  return (seen.get(key) as T | undefined) ?? null;
}

export function keepSeen<T>(key: string, value: T): T {
  seen.set(key, value);
  return value;
}

/** Goes up each time everything is forgotten, so an answer still on its way is not kept afterwards. */
let round = 0;

export function forgetSeen(): void {
  seen.clear();
  round += 1;
}

/**
 * Quietly loads addresses nobody has opened yet, so the first visit to a
 * screen is as quick as the second. A failure is left for the screen itself to report.
 */
export async function warmUp(paths: string[]): Promise<void> {
  const started = round;
  for (const path of paths) {
    if (seen.has(path)) continue;
    try {
      const response = await fetch(path, { cache: "no-store" });
      const answer: unknown = response.ok ? await response.json() : null;
      if (started !== round) return;
      // Do not overwrite what a screen loaded while this was on its way.
      if (answer && !seen.has(path)) seen.set(path, answer);
    } catch {
      return;
    }
  }
}
