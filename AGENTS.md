# Mack's Pizza of Stone Harbor

Website, online ordering, and live kitchen order board for Mack's Pizza (8301 3rd Avenue, Stone Harbor, NJ). Single Next.js 16 + React 19 + TypeScript + Postgres app replacing DineEngine and integrating with Square.

This is the only project instruction file. **Do not add a `CLAUDE.md`** (Claude Code reads `AGENTS.md` natively). Keep `AGENTS.md` under 23,000 bytes so every model harness reads it in full; put deep reference material in `docs/`:

- `docs/ORDERING-RULES.md` — business rules, pickup-block timing, kitchen shorthand, seating, owner decisions (Dec 9–11, 2026), and hands-on tour rules.
- `docs/ARCHITECTURE.md` — code layout, static-shell/Cache Components rules, non-blinking staff navigation, payment-safety invariants, Square/Resend/table-key internals, and pre-launch DNS/go-live checklist.
- `docs/reference/` — original family menus and requirements documents.

## Hard rules & invariants

- **Favour simple, conventional code** over clever abstractions, and keep `AGENTS.md` / `docs/` current when decisions change.
- **Plain English on screen:** copy is for restaurant staff and customers, never developers (American spelling, contractions, action-oriented buttons like "Turn sound on").
- **Database & RLS:** reach Postgres only through `db()` in `src/server/db.ts`. Every new table in `db/migrations/` must enable Row Level Security with no policies in the same migration file. Migrations must be backward-compatible (add before remove) because Vercel runs `scripts/migrate.mjs` before swapping in the new build. Never apply Supabase migrations by hand as another role (`macks_site` must own every table).
- **Static shells (`cacheComponents: true`):** never query Postgres from a page or layout and never use `export const dynamic` or `revalidate`. Use client fetches via `api()` to `route()`-wrapped API routes (`getSiteStatus()` and `getOrderStart()` in `src/server/site-status.ts` are the only `'use cache'` exceptions).
- **Local fonts only:** Merriweather + Source Serif 4 live in `src/app/fonts/` via `next/font/local`. Never switch to `next/font/google`.
- **Clock & pricing:** always ask `now(sql)` (`src/server/clock.ts`), never `new Date()`. Prices are integer cents including 6.625% NJ sales tax; never trust client totals (`checkItems` prices everything server-side).
- **Practice vs. live safety:** practice mode is a DB property (`practice_clock.enabled`). Never weaken `paymentMode()` guards, never let `mackspizza` login work on a non-practice DB, never send real emails for `note = 'practice'` orders, and never attach a practice or live `DATABASE_URL` to Vercel Preview builds.
- **Payment safety:** keep hold-before-charge (`pending`), `PaymentUnknown` retry lookup, `settleHeldOrders()`, `alreadyRefunded` 409 check, and `cancelSquareOrder` intact (`payment-safety.test.ts` must pass).
- **Staff screens & tour:** keep `StaffGate` once in `src/app/staff/layout.tsx` so switching staff screens never blanks (`e2e/admin.spec.ts`). After renaming staff buttons or changing staff screens, run `npx playwright test e2e/tour.spec.ts`.
- **Secrets:** never ask for keys or passwords in chat and never commit secrets. Dave enters hosting secrets directly in Vercel.

## Workflow (multi-model T3 Code & cloud)

- **Branch & PR flow:** work on short-lived branches or T3 worktrees, never push straight to `main`. Run `npm run check` (and `npm run e2e:web` when touching ordering, the board, or staff screens) before merging.
- **Current environments:** everything deployed to Vercel (`https://macks-pizza.vercel.app`) is currently the **Practice / Dev** site (Supabase `macks-pizza-practice`, ref `hqlnjjcjbosxploqrusg`, Square Sandbox). Merging to `main` deploys and migrates Practice automatically; verify `https://macks-pizza.vercel.app/api/health` reads `"database":"ok"` afterward. Live/Prod will be split into its own Vercel project + Supabase project after testing finishes.
- **Parked redesign:** keep the current navy/cream/charcoal serif styling centralized in `src/app/globals.css` and `src/components/` until the family picks the new public website design.

## Commands

- `npm run db:setup` — starts local Postgres 16 (Docker on Mac/Linux or native Postgres on Linux cloud VMs), creates `macks_dev`, `macks_test`, and `macks_e2e`, runs migrations on `macks_dev`, seeds practice logins (`david`, `bob`, `jodi`, `kitchen` / `macks-dev-1`), and writes `.env.local` if missing. Safe to re-run.
- `npm run dev` — local Next.js server against `.env.local` (`macks_dev`).
- `npm run check` — runs `npm run lint`, `npm run typecheck`, `npm test` (wipes `macks_test`), and `npm run build` (same checks as CI `check` job).
- `npm run e2e:web` (alias of `npm run test:e2e`) — full Playwright suite against `macks_e2e` on port `3210` (same as CI `browser` job). Stop any leftover port-3210 server after code edits.
- `npm run db:migrate` — applies `db/migrations/*.sql` to `DATABASE_URL`.
- `node scripts/add-login.mjs` — creates the first admin on a fresh live DB.
- `node scripts/practice-setup.mjs` — initializes a practice DB (refuses any DB containing real card orders).
- Claude Code Web cloud sessions run `.claude/hooks/session-start.sh` automatically (which delegates to `scripts/dev-setup.sh`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
