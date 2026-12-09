/**
 * The seats a phone can order from. Each table has a QR code that opens
 * `/t/<code>`: booths b1-b4, tables t1-t4 and c1-c4, outside o1-o4.
 */

/** Every table a phone can order from. */
export const TABLES = ["b1", "b2", "b3", "b4", "t1", "t2", "t3", "t4", "c1", "c2", "c3", "c4", "o1", "o2", "o3", "o4"];

const kinds: Record<string, string> = { b: "Booth", t: "Table", c: "Table", o: "Outside table" };

/** The code as the server stores it ("b2"), or undefined when it is not one of ours. */
export function tableCode(value: string | undefined): string | undefined {
  const code = (value ?? "").trim().toLowerCase();
  return /^[btco][1-4]$/.test(code) ? code : undefined;
}

/** "Booth B2", "Table T3", "Outside table O4", or "Counter". */
export function tableName(code: string | undefined): string {
  if (!code || code === "counter") return "Counter";
  const kind = kinds[code[0]?.toLowerCase()] ?? "Table";
  return `${kind} ${code.toUpperCase()}`;
}
