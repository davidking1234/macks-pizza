# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen order board for Mack's Pizza, 8301 3rd
Avenue, Stone Harbor, NJ. It replaces the DineEngine site and works with the
restaurant's existing Square account.

Read [AGENTS.md](AGENTS.md) before changing the code. See the [ordering rules](docs/ORDERING-RULES.md), [call desk examples](docs/SHORTHAND.md), [shift and outage card](docs/OPERATIONS.md) and [architecture](docs/ARCHITECTURE.md). The [Friday review](docs/FRIDAY-REVIEW.md) tracks rehearsal results and launch decisions.

## What is here

| For | Where | What |
| --- | --- | --- |
| Customers | `/`, `/menu`, `/home-bake-pies`, `/gallery` | The public website |
| Customers | `/order` | Order pies for pickup, choose a time, pay by card |
| Customers | `/order/<code>` | Their order: progress, and cancel while there is time |
| Customers | `/account` | Optional account: saved details and past orders |
| Customers | `/t/<table>`, `/counter` | Order from a phone at a table or the counter (off until switched on in Settings) |
| Staff | `/staff` | The live order board the kitchen works from |
| Managers | `/staff/orders`, `/staff/settings` | Order history; hours, limits, sold-out items |
| Admins | `/staff/reports`, `/staff/logins`, `/staff/emails`, `/staff/tables` | Sales, staff logins, emails sent, table QR codes |
| Admins | `/staff/practice` | Run a pretend night (practice site only) |

## Practice site and live site

There are two separate copies of the site, each with its own database:

- **Practice**: for trying things and training. A ribbon across the top says
  so. Orders are pretend, the clock can be set to any night, and a pretend
  busy Friday can be played. No real card is ever charged: it takes the test
  card 4111 1111 1111 1111, or Square's test mode once test keys are added.
- **Live**: the real restaurant. Real orders, real cards through Square.

Which one a copy is depends on its database, not on a setting someone could
flip by mistake. A practice database refuses a live Square key and a live
database refuses a test key.

## Working on it with Claude, from a phone or a browser

Nothing needs to be installed and no computer needs to be left on.

1. Ask David to add your GitHub account to this repository.
2. In Claude, open **Code**, connect your GitHub account when asked, and
   start a session on `macks-pizza`.
3. Say what you want changed, in plain words.

Each session sets itself up: it gets its own private practice copy of the
site and database, with pretend orders and pretend money, so nothing you try
there can reach the restaurant. When Claude has finished and its checks
pass, it puts the change on the practice site (https://macks-pizza.vercel.app),
usually within a few minutes, including any change the database needs.

You never need a password or key for Supabase, Vercel or Square. Those stay
in the hosting settings, and only David changes them.

## Running it locally (Mac or Linux)

Needs Node 22 and either Docker (recommended) or PostgreSQL 16.

```bash
npm ci
npm run db:setup
npm run dev
```

`npm run db:setup` starts a local PostgreSQL 16 container (`docker-compose.yml`, or native Postgres on Linux), creates `macks_dev`, `macks_test`, and `macks_e2e`, runs migrations, seeds practice logins (`david`, `bob`, `jodi`, `kitchen` with password `macks-dev-1`), and writes `.env.local` if missing.

Then open http://localhost:3000, and http://localhost:3000/staff to sign in.

## Checks

```bash
npm run check      # lint, typecheck, Vitest (macks_test), and production build
npm run e2e:web    # Playwright browser tests (macks_e2e on port 3210; alias: npm run test:e2e)
```

GitHub Actions runs both jobs on every pull request and push to `main`.

## Settings the hosting needs

Set these in Vercel (Project → Settings → Environment Variables). None of them
belongs in this repository.

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | The database address (Supabase "Transaction pooler" address) |
| `SQUARE_ACCESS_TOKEN` | Square access token: a Sandbox one on the practice site, the Production one on the live site |
| `SQUARE_APPLICATION_ID` | Square application id that goes with the token |
| `SQUARE_ENVIRONMENT` | `production` on the live site only; leave unset on the practice site |
| `SQUARE_LOCATION_ID` | Optional; the active location is found by itself |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email service key and the address emails come from. Until both are set, emails are saved for staff to read but not sent |
| `PRACTICE_EMAIL_ALLOWLIST` | Optional comma-separated test addresses. Practice sends only to these exact addresses. Leave empty to keep all practice email on screen. Live ignores this setting. |
| `NEXT_PUBLIC_SITE_URL` | The site's public address, once the real domain points here |

## Before going live

1. The owners try everything on the practice site and sign off.
2. Decide on the final look of the public pages (the current look follows the
   old site and is a placeholder).
3. Create the live database, run `npm run db:migrate` against it, and add the
   first admin with `node scripts/add-login.mjs` (admins add everyone else on
   the Logins screen). Do not run `practice-setup.mjs` on it.
4. In Vercel, give the live site the Production Square keys and
   `SQUARE_ENVIRONMENT=production`. Place one real order and refund it.
5. Connect the email service and send a test confirmation.
6. Have the owners read `/terms` and `/privacy`.
7. Point the domain at Vercel and set `NEXT_PUBLIC_SITE_URL`.
8. Switch off ordering on the old site.
