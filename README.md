# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen order board for Mack's Pizza, 8301 3rd
Avenue, Stone Harbor, NJ. It replaces the DineEngine site and works with the
restaurant's existing Square account.

`AGENTS.md` holds the ordering rules, the decisions made with the owners and
how the code is organised. Read it before changing anything.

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

## Running it on a computer

It needs Node 22 and PostgreSQL 16.

```bash
npm install
```

Create a database and point the site at it in a file called `.env.local`:

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/macks_dev
```

Create the tables:

```bash
npm run db:migrate
```

Make it a practice site with logins (prints the starting passcodes once):

```bash
node --env-file=.env.local scripts/practice-setup.mjs
```

Start it:

```bash
npm run dev
```

Then open http://localhost:3000, and http://localhost:3000/staff to sign in.

## Checks

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run test:e2e
```

`npm test` runs the rules and the server code against a test database
(`macks_test`, wiped each run). `npm run test:e2e` plays a whole practice
night in a real browser (see `e2e/README.md`). GitHub runs all of them on
every change.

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
