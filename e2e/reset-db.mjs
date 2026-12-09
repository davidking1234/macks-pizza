// Empties the browser-test database and sets it up as a fresh practice site
// with the test logins. It only ever touches a database whose name says it is
// for tests, so it cannot wipe the practice or live database by mistake.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const databaseUrl = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/macks_e2e";
/** Every test login uses this password (helpers.ts has the same one). */
const password = "e2e-password-1";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(script, args = []) {
  const result = spawnSync(process.execPath, [path.join(root, "scripts", script), ...args], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: ["ignore", "ignore", "pipe"],
  });
  if (result.status !== 0) throw new Error(`${script} failed:\n${result.stderr}`);
}

async function resetDatabase() {
  const name = new URL(databaseUrl).pathname.slice(1);
  if (!/e2e|test/.test(name)) throw new Error(`Refusing to wipe "${name}": the browser tests need a database with "e2e" or "test" in its name.`);
  const sql = postgres(databaseUrl, { onnotice: () => {}, prepare: false });
  try {
    await sql.unsafe("drop schema public cascade; create schema public;");
  } finally {
    await sql.end();
  }
  run("migrate.mjs");
  run("practice-setup.mjs", ["--password", password]);
}

await resetDatabase();
