# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen display for a family pizza restaurant at
8301 3rd Avenue, Stone Harbor, NJ. It replaces a site built on DineEngine,
which the family found hard to edit and impossible to customise.

The owner directs the work and Claude writes and maintains the code, so favour
simple, conventional code over clever abstractions, and keep this file current
when a decision changes.

This file is the only project instruction file. The owner does not want a
`CLAUDE.md`; Claude Code reads `AGENTS.md` when no `CLAUDE.md` exists, so do
not add one.

## The business

- Seasonal beach-town restaurant: opens around late April, closes around early
  November, fully closed in winter. Weekends only in spring and autumn, seven
  days a week from Memorial Day to Labor Day.
- Square is the point of sale and takes all payments.
- The main goal is saving staff time, especially in the understaffed shoulder
  season.

## What we are building

1. Public website: home, menu, family story, photo gallery, home-bake
   instructions, hours and location. Home, menu and home-bake pages exist.
2. Online ordering in three modes (see below), paid through Square.
3. The order board: a live browser page that replaces the shared Google Doc
   the kitchen uses today, on desktop, tablet and phone.
4. A staff screen for entering phone orders and controlling pickup times.
5. A "closed for the season" mode with the reopening date (`src/data/site.ts`).

6. A practice environment: the whole product running on fake money and fake
   orders, able to simulate a busy night (a full board with pies going in and
   out of the oven), with separate logins so the family can try it as a
   customer, a regular employee or an admin.

The owner wants a working demo well before the April opening so the family
can try it.

## How ordering works

From the family's requirements (`docs/reference/ordering-requirements.docx`)
and the owner's answers on December 9, 2026. The rules live in `src/lib/`
(timing in `pickup-times.ts`, pricing in `pricing.ts`, the shorthand reader in
`shorthand.ts`, tested against lines from the 2026 order log) and are applied
by `src/server/orders.ts`.

Today every order is typed into one shared Google Doc that all kitchen
devices watch. The doc is a list of five-minute blocks (11:35 to 9:20). Each
pie is one line of shorthand ("P 1/2 pep", "Mp ga"); the last line of an order
carries the time, name or table, and amount due. Staff stamp each pie IN (in
the oven) and OUT (done). The new board must keep this look and speed, with
online orders arriving by themselves.

Three order modes:

- Pick-up: online customers and phone orders entered by staff. Has a name and
  a pickup time to the minute. That minute is the customer's "number": they
  must give it, not just their name, to collect. Online orders pay by card;
  phone orders pay at pickup. Staff may give a phone order any time, even one
  that is taken or full.
- Dine-in: has a table number and no time choice. Today staff take the order
  and the party pays at the register or on a Square terminal at the table.
  Later, customers order and pay from their phone.
- Walk-in: ordered at the counter to take away, table is "counter". Today
  staff take the order; later customers can order and pay on their phone.
  Cash always means ordering face to face.

Timing rules (all numbers are staff settings):

- Online customers choose a five-minute block, starting no sooner than 10
  minutes from now. When the order is placed it gets the first free minute in
  that block (choose 5:15, get 5:16 if 5:15 is taken), and the customer is
  told that number. If the block filled up meanwhile, the next block is used.
- Every pie counts toward a block's maximum (20 on weekends): pickup, dine-in
  and walk-in, with Large, My Pie and Gluten Free each counting as one. A
  pickup order may not push a block past the maximum.
- Each pickup order normally holds its own minute, so a block takes five
  orders. If those total fewer than the minimum (15), online orders share
  minutes until the minimum is reached.
- Dine-in and walk-in orders ignore the maximum and are slotted 10 minutes
  from now, so people in the room are not kept waiting. (The requirements
  document says 5 minutes; the owner said 10. It is a setting.)
- Staff can remove individual blocks from what online customers are offered.

Staff will type phone orders in the same shorthand they use today, and the
system turns each line into a priced order. The reader never refuses a line:
unknown words become the name or a note. Prices the menu has no rule for
(quarters) are estimated and flagged for staff, and an
amount staff type ("$56") overrides ours. Ricotta and garlic on a white pie
are not charged.

Seating: booths b1-b4, tables t1-t4, c1-c4, outside o1-o4.

Shorthand: p pie, mp My Pie, sl slice; pep, mush, xch, on, gp, sge, rob
(broccoli rabe), brocc, g, s (seasoning), chick, mb, rrp, spin, bo, ric, tom,
sdt, anch; bw, ww, rg, ws, gn, mm, oc, ga, sb, tc, rc (red Crest), wc (white
Crest); wd well done, OL online order. On white pies, two letters give garlic
then seasoning: yy both, yn garlic only, ny seasoning only. Real orders also
carry free text such as "cut in 10", "quarter broc quarter mb", "to go".

## Decisions

- One repository and one Next.js app. The site, ordering and KDS share the
  menu, order types and Square integration, so splitting them would only add
  overhead. The KDS will live under its own route behind a staff login.
- Square is the authority on prices. The menu's structure lives in
  `src/data/menu.ts`. Each specialty pie is
  defined once and offered in three sizes (Large, My Pie, Gluten Free). Square
  stores each pie once per size; mapping to Square item IDs comes with ordering.
- Prices are stored in cents and include sales tax.
- Keep the look of the previous site for now: navy, cream and charcoal (no
  light blue), vintage family photos, serif type. The layout and code are our
  own.
- The main website design is parked, not final (December 9, 2026). The owner
  does not want the site to look copied from DineEngine and is discussing
  three alternative directions (generated with Juice) with the family. The
  design must be revisited and changed before go-live. Until then build
  everything in the current look, and keep colours, type and shared pieces in
  `globals.css` and `src/components/` so the look can be swapped in one place.
- Square charges New Jersey sales tax (6.625%) as included in the price, so
  menu prices are what the customer pays.

## Agreed with the owner (December 9, 2026)

Online ordering:

- Tips are offered at checkout, optional, nothing pre-selected: 10%, 15%,
  20% or a custom amount.
- Confirmation on screen and by email. The shop has a dedicated email address
  for online orders. Text messages may come later.
- Customers can pre-order up to 7 days ahead.
- At most 10 pies per online order; larger orders are told to call.
- Toppings can go on the whole pie or either half. Half specials are allowed
  online too. Each half costs half of what that whole pie would: a half
  special on a plain large pie is $28 plus half of the $12 difference, $34.
  Quarters stay phone-only and are flagged for a price check.
- Customers can cancel online, with an automatic refund, until a cut-off
  before the pickup time (a setting, 2 hours by default). After that they
  must call.
- Slices and fountain drinks are in-person only.
- Gluten free notice, shown on the menu beside the Gluten Free size, when a
  gluten free pie is added to an order, and on the confirmation. The owner
  asked for it short, about one line: "Made in a kitchen that uses wheat
  flour. We cannot guarantee it is gluten free or safe for celiac disease."
  (`glutenFreeNotice` in `src/lib/order-check.ts`.)

Ordering inside the restaurant:

- Phone ordering for dine-in (a QR code per table) and walk-in is built in
  full but is not a launch priority. Admin switches: dine-in phone ordering
  on or off; and, when on, whether guests may pay on their phone or must pay
  at the Square reader. The owner's boss (Bob) decides the settings.

Staff:

- Kitchen devices share one kitchen login that stays signed in.
- Three roles. Employee: see the board, stamp IN and OUT, enter, change and
  cancel orders, remove pickup times from online ordering, mark items sold
  out. Manager: also change hours, pies per block and lead times. Admin: also
  refunds, logins, the ordering switches above, season mode and reports.
- Pies per block by default: Monday to Thursday 10, Friday and Saturday 20,
  Sunday 15. Easy to change in the admin screen.
- No printing. Online orders appear on the board only.
- Shorthand: "gf" is a gluten free pie. "lite wd" is lightly well done (a
  little longer than usual, short of well done). "lt chz" is light cheese.

Practice site:

- Logins for David King, Bob Moloney and Jodi Adamchak. In practice mode each
  can switch between customer, employee, manager and admin.
- Fake money through Square's test mode, and a simulator for a busy night.

Working method:

- Claude merges finished work into `main` once lint, type checks, tests and
  the build pass. No review is needed while the product is not live.
- The owner wants Claude to do as much as possible without involving him.
  Never ask for keys or passwords in chat; he enters secrets himself in the
  service's own settings page.

Services:

- Database: Supabase project `macks-pizza-practice` (ref
  `hqlnjjcjbosxploqrusg`, organization DK Apps, region us-east-1). A separate
  project will hold live data at go-live.
- Hosting: Vercel, connected to this repository. Payments: Square (one
  location, `2X82K8K5FFDJT`). The real Square account must not be changed
  during the build; the practice site uses Square's test mode.

## How the code is organised

- Data is in Postgres, reached only from the server through `db()` in
  `src/server/db.ts` (the `postgres` package, plain SQL). `DATABASE_URL` is a
  local database in development and tests and Supabase on the practice and
  live sites. Every table has row level security on with no policies, so
  Supabase's public web API can read nothing. Schema changes are new files in
  `db/migrations/`, applied by `npm run db:migrate`.
- `src/lib/` is plain logic that runs in the browser and on the server.
  `src/server/` is server only: `orders.ts` (placing, changing, cancelling),
  `auth.ts` (sign-in), `payments.ts`, `emails.ts`, `settings.ts`, `clock.ts`,
  `simulator.ts`, `reports.ts`.
- Every page is a static shell. Anything that depends on who is asking or on
  live data is a client component that calls a route under `src/app/api/`
  with `api()` from `src/lib/api.ts`. Route handlers are wrapped in `route()`
  from `src/server/request.ts`: return a value and it is sent as JSON; throw
  `ApiError` (or `bad()`) with a message written for the person and it is
  sent as `{ error }`. Never read the database from a page or layout, and
  never use `export const dynamic` or `revalidate` (Cache Components is on).
- Sign-in is our own: scrypt password hashes, random session tokens stored
  only as SHA-256, httpOnly cookies (`macks_staff`, `macks_customer`).
  `requireStaff("manager")` in a route checks the role.
- Staff screens live under `/staff`, wrapped in `StaffGate` (sign-in and
  role) and `StaffFrame` (top bar and links), styled by
  `src/app/staff/staff.css`: plain and dense on purpose, not the public
  site's look. The public pages are in `src/app/(site)/`.
- Money is whole cents including tax. A day is `"2027-07-09"`, a time of day
  is minutes since midnight at the restaurant (`src/lib/time.ts`). Ask
  `now(sql)` in `src/server/clock.ts` for the time, never `new Date()`, so
  the practice clock works.
- Nothing a browser sends is trusted: `checkItems` in `src/lib/order-check.ts`
  rebuilds every order from the menu and the server prices it.
- Practice mode is a property of the database (`practice_clock.enabled`), not
  of the code: the practice site and the live site run the same build.
  Payments on a practice database are pretend (test card 4111 1111 1111 1111)
  or Square's sandbox, never real.
- Words on screen are for restaurant staff and customers, not developers:
  plain English, no jargon.

## Commands

- `npm run dev`: local server. It needs a database:
  `service postgresql start`, then
  `export DATABASE_URL=postgres://postgres:postgres@localhost:5432/macks_dev`,
  `npm run db:migrate`, and once
  `node scripts/practice-setup.mjs --password macks-dev-1` to make it a
  practice database with logins `david`, `bob`, `jodi` and `kitchen`.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`: run all
  four before committing; CI runs the same. `npm test` uses the local
  `macks_test` database (or `TEST_DATABASE_URL`) and wipes it.

## Layout

- `src/app/(site)/`: public pages. `src/app/staff/`: staff screens.
  `src/app/api/`: everything the screens ask the server.
- `src/components/`: shared pieces (header, footer, menu board);
  `src/components/staff/`: the order board and staff pieces
- `src/lib/`: ordering logic with tests beside it
- `src/server/`: database, sign-in, orders, payments, practice night
- `db/migrations/`: the database schema. `scripts/`: set-up scripts
- `src/data/menu.ts`: menu, toppings and prices
- `src/data/site.ts`: address, phone and links
- `public/brand/`: logos
- `public/photos/`: family and food photos
- `docs/reference/`: source documents from the family (printed menu, menu
  details, ordering requirements)

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
