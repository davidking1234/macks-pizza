# Architecture, Invariants & Go-Live Notes

## Code layout

- `src/app/(site)/` — public pages
- `src/app/staff/` — staff screens (plain, dense styling in `src/app/staff/staff.css`)
- `src/app/api/` — JSON API routes
- `src/components/` — shared public chrome; `src/components/order/` (customer ordering); `src/components/staff/` (KDS board, tour, staff screens)
- `src/lib/` — shared pure logic (browser + server) with Vitest tests beside it
- `src/server/` — server-only modules (`db.ts`, `orders.ts`, `auth.ts`, `payments.ts`, `emails.ts`, `email-send.ts`, `settings.ts`, `clock.ts`, `simulator.ts`, `reports.ts`, `limits.ts`, `square-hours.ts`, `table-keys.ts`, `site-status.ts`)
- `src/data/menu.ts` & `src/data/site.ts` — menu structure/prices (in cents, tax included) and restaurant info
- `db/migrations/` — ordered SQL migrations; `db/site-login.sql` — `macks_site` DB role setup
- `scripts/` — `dev-setup.sh`, `migrate.mjs`, `practice-setup.mjs`, `add-login.mjs`
- `e2e/` — Playwright tests simulating a full service night (see `e2e/README.md`)

## Core architectural rules

1. **Postgres & RLS:** All DB access goes through `db()` in `src/server/db.ts` (`postgres` package, plain SQL, `prepare: false` for Supabase Transaction pooler). Every table must enable Row Level Security with **no policies** in the same migration file so Supabase's public API can read nothing.
2. **Static shells & Cache Components:** `cacheComponents: true` is on in `next.config.ts`. Never read the database directly from a page or layout, and never use `export const dynamic` or `revalidate`. Live/user-specific data is fetched by client components via `api()` (`src/lib/api.ts`) hitting `src/app/api/` handlers wrapped in `route()` (`src/server/request.ts`, throwing `ApiError`/`bad()` for user-facing errors).
   - **Only `'use cache'` exceptions:** `getSiteStatus()` and `getOrderStart()` in `src/server/site-status.ts` (tag invalidated when settings save). `OrderFirstLook` renders the instant initial menu; `OrderApp` then fetches live state and checkout always waits for the live response.
3. **Zero-blank staff navigation** (tested in `e2e/admin.spec.ts`):
   - `StaffGate` lives once in `src/app/staff/layout.tsx` (never move it back into pages). Admin-only pages wrap themselves in `<Needs role="admin">`. Each screen renders `StaffFrame`.
   - Screens render last-known data immediately and refresh behind it (`useLoaded(address)` in `src/components/staff/loaded.ts`, or `lastSeen`/`keepSeen` in `seen.ts` for polling screens). `StaffGate` prefetches `firstLooks` after sign-in — addresses must match each screen's own exactly.
   - Cache clears and `StaffGate` remounts via `key` when the signed-in person, role view, or practice-night state changes.
   - Next keeps recent screens mounted with `display: none`; in tests prefer `getByRole` or check `getClientRects().length > 0` instead of `document.querySelector` / `getByLabel`.
4. **Time & money:** Money is integer cents including tax. Dates are `"YYYY-MM-DD"`; times of day are minutes since midnight at the restaurant (`src/lib/time.ts`). Always call `now(sql)` in `src/server/clock.ts` — never `new Date()` — so the practice clock works.
5. **Server-side pricing & validation:** Never trust browser payloads; `checkItems` (`src/lib/order-check.ts`) rebuilds and prices every order on the server.
6. **Auth & table QR keys:**
   - Custom scrypt password hashes + random session tokens stored only as SHA-256 in httpOnly cookies (`macks_staff`, `macks_customer`). Use `requireStaff("manager")` etc. in routes.
   - New staff must change their password at first sign-in; changing password revokes other sessions. Customer password resets (`requestPasswordReset`, `resetPassword` in `auth.ts`) use 1-hour single-use hashed tokens.
   - Table/counter QR links (`/t/b2?k=<key>`, `/counter?k=<key>`) are derived from a secret in settings (`src/server/table-keys.ts`); orders without a valid key are refused. "Make new codes" rotates the secret. `src/components/order/table-key.ts` preserves `k` across ordering steps.
7. **Practice vs. live isolation:** Practice mode is a database property (`practice_clock.enabled`), never a build flag. `paymentMode()` in `src/server/payments.ts` refuses production Square keys on a practice DB, and live DBs only charge with `SQUARE_ENVIRONMENT=production` + token.

## Payment safety invariants

`payment-safety.test.ts` uses Postgres and a Square stand-in to exercise both pickup and in-person checkout.

- **Hold before charge.** Write the order as `pending` before contacting Square. After payment completes, queue the email inside a savepoint in the confirmation transaction. A queue insert failure records an activity entry and leaves the order intact. The same applies to cancellation. A clear decline releases the hold. A decline or order total mismatch calls `cancelSquareOrder`. A fresh attempt after a decline gets a new itemized order.
- **Retry the same order.** The database stores a hash of the checkout key and a separate hash of the validated order. A retry with the same key and details checks Square for the original payment first. Even if the card form returns a new token, both Square idempotency keys stay the same. An incomplete lookup or unsettled payment keeps the hold (`PaymentUnknown`). A retry after the promised time directs the customer to call.
- **Coordinate with cleanup.** `payment_claim_until` lets one worker charge or settle the hold without keeping a database transaction open during network calls. The six-minute claim expires after a crash. A hold with no charge started expires after ten minutes. Once charging starts it counts toward capacity until confirmed or released. After 15 minutes only `settleHeldOrders()` can claim it. Cleanup checks the original payment mode and refunds a completed charge before deleting the hold.
- **Protect refunds and cancellations.** Check `alreadyRefunded` under the order lock and return `409` on a stale amount. Both actions use the same one-minute claim. A cancellation keeps its pickup slot until Square accepts the refund. Record the cancellation, refund and activity together. If the answer is lost, retry the same action and amount with the same Square key.

**Operational limits.** Cleanup runs after requests and depends on traffic. There is no Square webhook receiver. An accepted `PENDING` refund can still fail later. Check uncertain refunds in Square before issuing a separate refund. Test lost responses and refund settlement in Square Sandbox before launch.

## Rate limits, email, Square hours & health

- **Rate limits (`src/server/limits.ts`):** `countAttempt` limits pay attempts, table orders, sign-ups, and sign-ins per IP (and table/name). Practice DBs get 10x+ roomier order limits for family practice nights.
- **Emails.** Queue messages in `emails` first. Delivery requires `RESEND_API_KEY` and `EMAIL_FROM`. On a practice database it also requires an exact recipient match in `PRACTICE_EMAIL_ALLOWLIST`. Practice subjects start with `[Practice]`. Simulated orders (`note = 'practice'`) stay on screen even after a reset deletes their order. The worker records `sent_at` only after provider acceptance. It hides private links on acceptance, after three failed attempts, or on the next cleanup after 24 hours. See [email recovery](MESSAGING.md#existing-email-and-future-caller-lookup).
- **Opening hours (`src/server/square-hours.ts`):** Two-way sync with Square when keys are configured; failed pushes are recorded and retried.
- **Health (`/api/health`):** Reports DB connectivity and categorized failure mode (wrong password, unreachable host, placeholder) without leaking credentials. Vercel has no IPv6, so `DATABASE_URL` must use Supabase's **Shared pooler in Transaction mode** (`...pooler.supabase.com:6543`).

## Services & deployments

- **Practice DB:** Supabase project `macks-pizza-practice` (ref `hqlnjjcjbosxploqrusg`, org DK Apps, `us-east-1`). Reached by Vercel as `macks_site` (`db/site-login.sql`), which owns the tables.
- **Deploys:** Vercel `vercel-build` runs `node scripts/migrate.mjs --if-configured && next build`. Preview deploys have no `DATABASE_URL` and skip migrations (never attach practice or live `DATABASE_URL` to previews).
- **Zero-downtime migrations:** Always add before removing so the currently running app keeps working while a deploy runs. Never apply migrations to Supabase manually under another role — tables must remain owned by `macks_site`.
- **Square:** Location `2X82K8K5FFDJT`. Practice Vercel currently uses Square Sandbox keys (`SQUARE_ENVIRONMENT` unset; test card `4111 1111 1111 1111` any CVV, CVV `911` declines). Never touch the real Square account during practice/dev.

## Still to do before April 2027 go-live

- **Owner / hosting steps (owner enters keys directly, never in chat):**
  - Separate live Supabase project + live Vercel project/branch (`production`) on a paid Vercel plan.
  - Production Square keys + `SQUARE_ENVIRONMENT=production`; place and refund one real test order.
  - Resend account + `EMAIL_FROM` on the restaurant's domain.
  - Owner review of `/terms` and `/privacy`, and sign-off before live payments.
- **Domain & DNS (`mackspizzaofstoneharbor.com`):**
  - Managed at Network Solutions (`networksolutions.com/ipage`, legacy Verio → iPage → Network Solutions account; owner verified login Dec 10, 2026). Public WHOIS lists Tucows + `ns1.verio.com`/`ns2.verio.com`; renews May 12, 2027; registered in owner's uncle's name.
  - As of Dec 10, 2026: `www` is a CNAME to DineEngine, apex points to old Verio/iPage host, and **MX (`mx.mackspizzaofstoneharbor.com`) + SPF records exist** — verify email usage before changing nameservers or transferring registrar. Going live only requires updating `www` and apex records.
- **Not yet verified end-to-end:**
  - `findPayment` recovery after a lost Square response, and production Square keys (all other Square sandbox flows passed Dec 9, 2026).
  - Real email delivery via Resend.
  - Real phone/tablet testing.
  - Final public website redesign.
