/**
 * The seats a phone can order from. Each table has a QR code that opens
 * `/t/<code>`: booths b1-b4, tables t1-t4 and c1-c4, outside o1-o4.
 */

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
