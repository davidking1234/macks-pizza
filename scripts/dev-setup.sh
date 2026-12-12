#!/usr/bin/env bash
# Sets up local Postgres databases (macks_dev, macks_test, macks_e2e),
# applies migrations to macks_dev, and seeds practice logins if empty.
# Works with any coding agent or terminal:
#   - Uses an already-running Postgres on localhost:${MACKS_PG_PORT:-5432}
#   - Otherwise starts Docker Compose (`docker-compose.yml`) when Docker is running
#   - Otherwise starts/installs native PostgreSQL on Debian/Ubuntu cloud VMs
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PORT="${MACKS_PG_PORT:-5432}"
LOCAL="postgres://postgres:postgres@localhost:${PORT}"

# 1. Dependencies first (the bootstrap uses the repo's `postgres` npm package so
#    host `psql` is never required).
if [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund
fi

pg_ready() {
  node --input-type=module -e '
    import postgres from "postgres";
    const sql = postgres(process.argv[1], { max: 1, connect_timeout: 2, onnotice: () => {} });
    try { await sql`select 1`; } finally { await sql.end({ timeout: 1 }); }
  ' "$LOCAL/postgres" >/dev/null 2>&1
}

wait_for_pg() {
  for _ in $(seq 1 30); do
    pg_ready && return 0
    sleep 1
  done
  return 1
}

# 2. Ensure Postgres is reachable on localhost:$PORT.
if ! pg_ready; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    if docker compose version >/dev/null 2>&1; then
      docker compose up -d postgres
    elif docker ps -a --format '{{.Names}}' | grep -qx 'macks-pizza-db'; then
      docker start macks-pizza-db >/dev/null
    else
      docker run -d \
        --name macks-pizza-db \
        --restart unless-stopped \
        -e POSTGRES_USER=postgres \
        -e POSTGRES_PASSWORD=postgres \
        -e POSTGRES_DB=macks_dev \
        -p "127.0.0.1:${PORT}:5432" \
        -v macks_pgdata:/var/lib/postgresql/data \
        postgres:16 >/dev/null
    fi
    wait_for_pg
  elif [ "$(uname -s)" = "Linux" ] && command -v apt-get >/dev/null 2>&1; then
    as_root() {
      if [ "$(id -u)" = "0" ]; then "$@"; else sudo "$@"; fi
    }
    as_postgres() {
      if [ "$(id -u)" = "0" ]; then su postgres -c "$1"; else sudo -u postgres sh -c "$1"; fi
    }
    if ! ls /usr/lib/postgresql/*/bin/postgres >/dev/null 2>&1; then
      as_root apt-get update
      as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql
    fi
    if ! pg_isready -q -h localhost -p "$PORT"; then
      as_root service postgresql start
      for _ in $(seq 1 30); do
        pg_isready -q -h localhost -p "$PORT" && break
        sleep 1
      done
    fi
    if ! pg_ready; then
      as_postgres "psql -q -c \"alter user postgres password 'postgres'\""
    fi
    wait_for_pg
  else
    echo "Postgres is not running on localhost:${PORT} and Docker is unavailable." >&2
    echo "Start Docker Desktop (then re-run 'npm run db:setup') or start a local Postgres 16 server." >&2
    exit 1
  fi
fi

# 3. Ensure macks_dev, macks_test, and macks_e2e databases exist.
node --input-type=module -e '
  import postgres from "postgres";
  const sql = postgres(process.argv[1], { max: 1, onnotice: () => {} });
  try {
    for (const name of ["macks_dev", "macks_test", "macks_e2e"]) {
      const rows = await sql`select 1 from pg_database where datname = ${name}`;
      if (rows.length === 0) {
        await sql.unsafe(`create database ${name}`);
        console.log(`created database ${name}`);
      }
    }
  } finally {
    await sql.end();
  }
' "$LOCAL/postgres"

# 4. Migrate and seed macks_dev as a practice database (fake orders/money only).
DATABASE_URL="$LOCAL/macks_dev" node scripts/migrate.mjs >/dev/null
staff_count="$(node --input-type=module -e '
  import postgres from "postgres";
  const sql = postgres(process.argv[1], { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql`select count(*)::int as count from staff`;
    console.log(row.count);
  } finally {
    await sql.end();
  }
' "$LOCAL/macks_dev")"

if [ "$staff_count" = "0" ]; then
  DATABASE_URL="$LOCAL/macks_dev" node scripts/practice-setup.mjs --password macks-dev-1 >/dev/null 2>&1
  echo "seeded practice logins on macks_dev (david, bob, jodi, kitchen / macks-dev-1)"
fi

# 5. Create .env.local if absent so `npm run dev` works out of the box.
if [ ! -f .env.local ]; then
  printf 'DATABASE_URL=%s/macks_dev\n' "$LOCAL" > .env.local
fi

echo "Mack's Pizza local databases ready on localhost:${PORT} (macks_dev, macks_test, macks_e2e)"
