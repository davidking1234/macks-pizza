import { connection } from "next/server";
import { db, hasDatabase } from "@/server/db";

/**
 * Whether the site can reach its database, and if not, what kind of problem
 * it is. Nothing secret is ever sent: no address, name or password, only
 * which sort of address it is and the kind of failure.
 */

interface Health {
  database: "ok" | "problem";
  problem?: string;
  /** Which of Supabase's addresses is in use, worked out from its shape. */
  address?: string;
  code?: string;
}

function addressKind(url: URL): string {
  const port = url.port || "5432";
  if (url.hostname.endsWith("pooler.supabase.com")) return port === "6543" ? "transaction pooler" : "session pooler";
  if (/^db\..+\.supabase\.co$/.test(url.hostname)) return port === "6543" ? "dedicated pooler" : "direct connection";
  return "another address";
}

function explain(error: unknown, password: string): Pick<Health, "problem" | "code"> {
  const found = error as { code?: string; message?: string; errors?: { code?: string; message?: string }[] };
  // When several addresses were tried, the first failure says why.
  const first = found.errors?.[0] ?? found;
  const code = String(first.code ?? found.code ?? "");
  const message = String(first.message ?? found.message ?? "");
  if (code === "28P01" || /password authentication failed/i.test(message)) {
    return { code, problem: "The database refused the password in the address." };
  }
  if (/tenant or user not found/i.test(message)) {
    return { code, problem: "The database did not recognize the name in the address. Copy the address again from the Transaction pooler section." };
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return { code, problem: "The server name in the address could not be found." };
  if (code === "ENETUNREACH" || code === "EHOSTUNREACH" || code === "EADDRNOTAVAIL") {
    return { code, problem: "This address cannot be reached from here. Use the Shared pooler address (the one marked IPv4 compatible), in Transaction mode." };
  }
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "CONNECT_TIMEOUT") {
    return { code, problem: "The database did not answer at that address." };
  }
  // Anything else: the database's own words, with the password taken out in case it is quoted.
  const safe = password ? message.split(password).join("(password)").split(encodeURIComponent(password)).join("(password)") : message;
  return { code, problem: safe.slice(0, 200) || "The database could not be reached." };
}

export async function GET(): Promise<Response> {
  await connection();
  const answer = (health: Health) => Response.json(health, { status: health.database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  if (!hasDatabase()) return answer({ database: "problem", problem: "No database address is set." });

  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return answer({ database: "problem", problem: "The database address is not a complete address. A symbol in the password can break it." });
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    return answer({ database: "problem", problem: "The database address should start with postgresql://" });
  }
  const password = decodeURIComponent(url.password);
  const address = addressKind(url);
  if (/YOUR-PASSWORD/i.test(raw) || /^\[.*\]$/.test(password)) {
    return answer({ database: "problem", address, problem: "The address still has the [YOUR-PASSWORD] placeholder, or square brackets around the password." });
  }
  if (raw !== raw.trim()) {
    return answer({ database: "problem", address, problem: "The address has a space or a line break at the start or end." });
  }
  try {
    await db()`select 1`;
    await db()`select enabled from practice_clock`;
    return answer({ database: "ok", address });
  } catch (error) {
    console.error("Database check failed", error);
    const found = explain(error, password);
    // Supabase's own server names are only reachable over IPv6, which most hosts (Vercel included) do not have.
    const unreachable = ["ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "EADDRNOTAVAIL", "ETIMEDOUT", "CONNECT_TIMEOUT"].includes(found.code ?? "");
    if (unreachable && (address === "dedicated pooler" || address === "direct connection")) {
      found.problem = "This address cannot be reached from here. Use the Shared pooler address (the one marked IPv4 compatible), in Transaction mode.";
    }
    return answer({ database: "problem", address, ...found });
  }
}
