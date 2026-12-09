#!/bin/bash
# Gets a Claude Code cloud session ready to work on this project: the packages,
# a local Postgres with the databases the tests use, and a practice database
# for `npm run dev`. Safe to run again; it skips whatever is already done.
set -euo pipefail

# Only in cloud sessions. On someone's own computer, see README.md.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

LOCAL=postgres://postgres:postgres@localhost:5432

as_postgres() {
  if [ "$(id -u)" = "0" ]; then su postgres -c "$1"; else sudo -u postgres sh -c "$1"; fi
}
as_root() {
  if [ "$(id -u)" = "0" ]; then "$@"; else sudo "$@"; fi
}

# 1. Postgres, installed only if it is missing.
if ! ls /usr/lib/postgresql/*/bin/postgres >/dev/null 2>&1; then
  as_root apt-get update
  as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql
fi
if ! pg_isready -q -h localhost; then
  as_root service postgresql start
  for _ in $(seq 1 30); do
    pg_isready -q -h localhost && break
    sleep 1
  done
fi
pg_isready -q -h localhost

# The tests and the commands in AGENTS.md sign in as postgres / postgres.
if ! psql -q "$LOCAL/postgres" -c "select 1" >/dev/null 2>&1; then
  as_postgres "psql -q -c \"alter user postgres password 'postgres'\""
fi
for name in macks_dev macks_test macks_e2e; do
  if [ "$(psql -At "$LOCAL/postgres" -c "select 1 from pg_database where datname = '$name'")" != "1" ]; then
    psql -q "$LOCAL/postgres" -c "create database $name"
  fi
done

# 2. Packages, only when the list of them has changed since the last install.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install --no-audit --no-fund
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
fi

# 3. A practice database for `npm run dev`, with logins david, bob, jodi and
#    kitchen (password macks-dev-1). Only fake orders and fake money live here.
DATABASE_URL="$LOCAL/macks_dev" node scripts/migrate.mjs >/dev/null
if [ "$(psql -At "$LOCAL/macks_dev" -c "select count(*) from staff")" = "0" ]; then
  if ! output=$(DATABASE_URL="$LOCAL/macks_dev" node scripts/practice-setup.mjs --password macks-dev-1 2>&1); then
    echo "$output" >&2
    exit 1
  fi
fi

# 4. Commands in this session use the practice database unless told otherwise.
if [ -n "${CLAUDE_ENV_FILE:-}" ] && ! grep -q "DATABASE_URL" "$CLAUDE_ENV_FILE" 2>/dev/null; then
  echo "export DATABASE_URL=\"\${DATABASE_URL:-$LOCAL/macks_dev}\"" >> "$CLAUDE_ENV_FILE"
fi
