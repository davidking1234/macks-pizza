// Applies the SQL files in db/migrations, in order, to DATABASE_URL.
// Each file runs once; what has run is recorded in schema_migrations.
//
// The hosting service runs this before it builds the site (`vercel-build` in
// package.json), so a database change goes live with the code that needs it.
// `--if-configured` makes it do nothing where no database is set, which is
// the case for preview builds.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url && process.argv.includes("--if-configured")) {
  console.log("no database is set here, so there is nothing to bring up to date");
  process.exit(0);
}
if (!url) {
  console.error("Set DATABASE_URL first, for example postgres://postgres:postgres@localhost:5432/macks_dev");
  process.exit(1);
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

// A database on another machine is reached over an encrypted connection (as in src/server/db.ts).
function encryption(address) {
  try {
    const parsed = new URL(address);
    if (parsed.searchParams.has("sslmode")) return {};
    return ["localhost", "127.0.0.1", "::1", "[::1]", ""].includes(parsed.hostname) ? {} : { ssl: "require" };
  } catch {
    return {};
  }
}

const sql = postgres(url, { onnotice: () => {}, prepare: false, max: 1, ...encryption(url) });

try {
  await sql.begin(async (tx) => {
    // Two deploys at once take turns (here and for each file below).
    await tx`select pg_advisory_xact_lock(726257)`;
    await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    // Keep Supabase's public web API out of this table too.
    await tx`alter table schema_migrations enable row level security`;
  });
  const done = new Set((await sql`select name from schema_migrations`).map((row) => row.name));
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) {
    if (done.has(name)) continue;
    const text = await readFile(path.join(dir, name), "utf8");
    const applied = await sql.begin(async (tx) => {
      // The second of two deploys finds the work done.
      await tx`select pg_advisory_xact_lock(726257)`;
      const [already] = await tx`select 1 from schema_migrations where name = ${name}`;
      if (already) return false;
      await tx.unsafe(text);
      await tx`insert into schema_migrations (name) values (${name})`;
      return true;
    });
    if (applied) console.log(`applied ${name}`);
  }
  console.log("database is up to date");
} finally {
  await sql.end();
}
