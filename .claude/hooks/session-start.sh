#!/bin/bash
# Gets a Claude Code cloud session ready to work on this project: packages,
# local Postgres databases (macks_dev, macks_test, macks_e2e), migrations, and
# practice logins. Safe to run again; skips whatever is already done.
set -euo pipefail

# Only in Claude Code cloud sessions. Locally or on a cloud VM, run `npm run db:setup`.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# Refresh packages only when the lockfile or setup scripts change.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install --no-audit --no-fund
  sha256sum .claude/hooks/session-start.sh scripts/dev-setup.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
fi

bash scripts/dev-setup.sh

# Commands in this session use the local practice database unless told otherwise.
LOCAL="postgres://postgres:postgres@localhost:${MACKS_PG_PORT:-5432}"
if [ -n "${CLAUDE_ENV_FILE:-}" ] && ! grep -q "DATABASE_URL" "$CLAUDE_ENV_FILE" 2>/dev/null; then
  echo "export DATABASE_URL=\"\${DATABASE_URL:-$LOCAL/macks_dev}\"" >> "$CLAUDE_ENV_FILE"
fi
