/**
 * The key from the code a guest scanned at a table or the counter. It
 * arrives in the address (`/t/b2?k=...`), which the order pages rewrite as
 * the guest moves between steps, so it is kept on the phone as well.
 */

const STORE = "macks-table-keys";

function saved(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORE) ?? "{}");
    return value && typeof value === "object" ? (value as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** The key for this table (or "counter"): from the address if it is there, else the one scanned earlier. */
export function tableKey(place: string): string {
  if (typeof window === "undefined") return "";
  const fromAddress = new URLSearchParams(window.location.search).get("k");
  const keys = saved();
  if (fromAddress && keys[place] !== fromAddress) {
    try {
      window.localStorage.setItem(STORE, JSON.stringify({ ...keys, [place]: fromAddress }));
    } catch {
      // A phone that will not save it still has it in the address for now.
    }
  }
  return fromAddress || keys[place] || "";
}
