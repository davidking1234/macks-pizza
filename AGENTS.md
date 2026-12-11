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

1. Public website: home, menu, photo gallery, home-bake instructions, hours
   and location, terms and privacy.
2. Online ordering in three modes (see below), paid through Square: `/order`
   (pickup), `/t/<table>` (dine-in), `/counter` (walk-in), `/order/<code>`
   (confirmation, progress and cancelling) and `/account`.
3. The order board at `/staff`: a live browser page that replaces the shared
   Google Doc the kitchen uses today, on desktop, tablet and phone. It scrolls
   down the page by default and can be switched to side by side.
4. Staff screens under `/staff`: orders by day, settings (hours, pies per
   block, lead times, ordering switches, season), emails, reports, table QR
   codes, logins, my account and the practice night.
5. A "closed for the season" mode with the reopening date, set in Settings.
6. A practice environment: the whole product running on fake money and fake
   orders, able to simulate a busy night (a full board with pies going in and
   out of the oven), with separate logins so the family can try it as a
   customer, a regular employee or an admin.

All six are built (December 2026). The owner wants the family to try it well
before the April 2027 opening. What is left is under "Still to do" below.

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
  must give it, not just their name, to pick up. Online orders pay by card;
  phone orders pay at pickup. Staff may give a phone order any time, even one
  that is taken or full.
- Dine-in: has a table number and no time choice. Today staff take the order
  and the party pays at the register or on a Square terminal at the table.
  Later, customers order and pay from their phone.
- Walk-in: ordered at the counter for takeout, table is "counter". Today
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
  minutes until the minimum is reached. The owner confirmed this on
  December 10, 2026: sharing a number is wanted so a block can fill up, and
  the counter then asks for the name as well as the number. On screen the
  two settings are called "Most pies" and "Share numbers until" (the word
  "minimum" confused people), the board tags orders that share a number
  "SHARED, ASK NAME", and customers are told to give their number and name.
- Dine-in and walk-in orders ignore the maximum and are slotted 10 minutes
  from now, so people in the room are not kept waiting. (The requirements
  document says 5 minutes; the owner said 10. It is a setting.)
- Staff can remove individual blocks from what online customers are offered.

Staff will type phone orders in the same shorthand they use today, and the
system turns each line into a priced order. Pies typed on one line are
split at each "/" (`entryLines` in `shorthand.ts`, used by the board's
preview and by the server alike), with or without spaces round it, while
"1/2" and "1/4" stay whole. The reader never refuses a line:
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

- Ordering from a guest's own phone, for dine-in (a QR code per table) and
  walk-in, is built in full but is not a launch priority. Admin switches:
  table ordering on or off; and, when on, whether guests may pay on their
  phone or must pay at the Square reader. The owner's boss (Bob) decides the
  settings. On screen these are "Table ordering" and "Counter ordering",
  never "phone ordering": to the family a phone order is a customer who
  calls.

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
- One shared sign-in for anyone trying the practice site, at the owner's
  request (December 2026): name `mackspizza`, password `password`, an admin.
  It is public on purpose and written on the practice sign-in screen. It
  must only ever work on a practice database: `loginStaff` in
  `src/server/auth.ts` refuses the name outright on a real one and makes (or
  repairs) the login on a practice one, and its password cannot be changed.
  Never add it to `scripts/add-login.mjs` or a migration.
- A hands-on tour instead of a written guide (the owner asked for this in
  place of the PDF, which is gone). After signing in on the practice site a
  person chooses "Take the tour" or "Go straight to the board"; the Tour
  screen (`/staff/tour`) starts it again, one chapter at a time if wanted,
  and holds the shorthand list.
- What the owner asked for after trying it (December 11, 2026), to keep:
  - The practice sign-in screen is one form with the shared name and
    password already filled in and one "Sign in" button. Not a second
    button beside the form: two ways in confused him.
  - The welcome choice is pick one (it highlights), then "Continue". A
    choice must not act the moment it is tapped.
  - Each tour step has one way forward. A step that asks for something
    has a button that does it on the real screen ("Do it for me", "Type
    it for me") and the tour then moves on by itself; a step that only
    explains has "Next". No separate "Skip". If the screen will not take
    it, the tour moves on after a few seconds (`DONE_FOR_YOU_MS`).
  - American wording, with contractions, as people talk: "a customer
    named Rivera calls", not "someone called Rivera"; "canceled", "pick
    up", "takeout", "username", "temporary password", "check the box". A
    button says what tapping it does ("Turn sound on"), not the state.
  - He asked for a fresh-eyes review and "tightening up". What came of it:
    the tour is 38 steps in 11 chapters (it was 59), about 15 minutes; the
    story runs in the order it would happen (order, callback, oven, pay,
    hand over); the tour changes screen by itself; a chapter started on
    its own stops at its end and asks whether to go on.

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
- The deployed practice site (https://macks-pizza.vercel.app) reaches the
  database as its own login, `macks_site` (see `db/site-login.sql`), through
  Supabase's Shared pooler. `macks_site` owns the tables, so the site can
  bring its own database up to date when it deploys (see Commands). The
  owner's Mac has the Vercel and Supabase command-line tools signed in;
  `DATABASE_URL` was set from there. Nothing else needs the Mac.
- Hosting: Vercel, connected to this repository. Payments: Square (one
  location, `2X82K8K5FFDJT`). The real Square account must not be changed
  during the build; the practice site uses Square's test mode.

## How the code is organised

- Data is in Postgres, reached only from the server through `db()` in
  `src/server/db.ts` (the `postgres` package, plain SQL). `DATABASE_URL` is a
  local database in development and tests and Supabase on the practice and
  live sites. Every table has row level security on with no policies, so
  Supabase's public web API can read nothing. Schema changes are new files in
  `db/migrations/`, applied by `npm run db:migrate`. A new table must turn
  row level security on in the same file.
- The two typefaces, Merriweather for headings and Source Serif 4 for
  everything else, are files in `src/app/fonts/`, loaded with
  `next/font/local`, so a build needs nothing from the internet. Do not go
  back to `next/font/google`: it fails where the network is restricted. The owner chose Source Serif 4 on
  December 10, 2026: the earlier body face (IM Fell DW Pica, from the
  DineEngine site) was hard to read.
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
  The one exception is `getSiteStatus()` in `src/server/site-status.ts`
  (season, hours, whether ordering is on, practice or not): it is cached with
  `'use cache'` under a tag that saving the settings clears, and the header,
  home page, layout and `robots.ts` read it. `getOrderStart()` beside it is
  cached the same way and gives `/order` enough (ordering on or off, the
  most pies, what is sold out) to send the menu in the page itself, so a
  slow phone shows it in under a second instead of "Loading…".
  `OrderFirstLook` draws that first menu; `OrderApp` then asks the server
  what is true right now, and checkout always waits for that answer.
- Sign-in is our own: scrypt password hashes, random session tokens stored
  only as SHA-256, httpOnly cookies (`macks_staff`, `macks_customer`).
  `requireStaff("manager")` in a route checks the role.
- Staff screens live under `/staff`, styled by `src/app/staff/staff.css`:
  plain and dense on purpose, not the public site's look. The public pages
  are in `src/app/(site)/`.
- Going from one staff screen to another must never blank the page (the
  owner asked for this; `e2e/admin.spec.ts` tests it). So:
  - `StaffGate` (who is signed in, their role) is in
    `src/app/staff/layout.tsx`, once for all screens. Do not put it back in
    the pages. A screen for admins only wraps itself in `<Needs role="admin">`.
    Each screen draws `StaffFrame` (top bar and links) itself.
  - A screen opens with the last answer it had and loads a fresh one behind
    it: `useLoaded(address)` in `src/components/staff/loaded.ts`, or
    `lastSeen`/`keepSeen` in `seen.ts` for the screens that poll. The gate
    also loads the other screens' first answers shortly after sign-in
    (`firstLooks`; its addresses must match the screens' own exactly).
  - That memory is forgotten when the person or role changes and after any
    practice-night action. A change of person or role also starts every
    screen afresh (the `key` in `StaffGate`).
  - Next keeps the last few screens in the page, hidden (`display: none`),
    to come back to. Their effects stop while hidden and run again on
    return, and a hidden scroll area loses its place. `document.querySelector`
    and `getByLabel` can match hidden screens: in tests use `getByRole`, or
    check `getClientRects().length > 0`.
- Money is whole cents including tax. A day is `"2027-07-09"`, a time of day
  is minutes since midnight at the restaurant (`src/lib/time.ts`). Ask
  `now(sql)` in `src/server/clock.ts` for the time, never `new Date()`, so
  the practice clock works.
- Nothing a browser sends is trusted: `checkItems` in `src/lib/order-check.ts`
  rebuilds every order from the menu and the server prices it.
- Practice mode is a property of the database (`practice_clock.enabled`), not
  of the code: the practice site and the live site run the same build.
  Payments on a practice database are pretend (test card 4111 1111 1111 1111,
  declined card 4000 0000 0000 0002) or Square's sandbox, never real.
  `paymentMode()` in `src/server/payments.ts` decides: a practice database
  refuses production Square keys, and a live database charges only with
  `SQUARE_ENVIRONMENT=production` and a token.
- Paying is built so that a lost answer from the card company can never leave
  a charge without an order. A paid order is first written as a held
  (`pending`) row, then the card is charged, then the row is confirmed. A
  clear refusal deletes the row. No answer keeps it (`PaymentUnknown`, the
  browser is told to retry with the same checkout key); the retry finds the
  same row and asks Square for a payment with that order code before charging
  again. `settleHeldOrders()` refunds and removes holds that got no answer
  after 15 minutes. The checkout key is stored only as a hash, and the same
  request sent twice returns the same order. Keep these properties when
  touching `placeOnlineOrder`, `placeInPersonOrder` or `payments.ts`;
  `payment-safety.test.ts` plays each case against a pretend Square.
- A refund request says how much the screen showed as already refunded
  (`alreadyRefunded`). If the order has been refunded since, `refundOrder`
  pays nothing and answers 409, so a second press can never refund twice,
  whether it arrives at the same moment or later.
- Square keeps an itemised order beside each payment. When a card is clearly
  refused, or the totals do not match, that Square order is cancelled
  (`cancelSquareOrder`) so no unpaid open order is left in Square's records.
  Each try with new card details makes its own Square order. When Square gives
  no answer nothing is cancelled, because the payment may have gone through.
- Limits (`countAttempt` in `src/server/limits.ts`): pay tries, table orders,
  new accounts and sign-ins are counted per address (and per table or name).
  The order limits are ten or more times roomier on a practice database so a
  practice night from one building is not cut short.
- Emails are written to the `emails` table first and sent by
  `sendWaitingEmails` (`src/server/email-send.ts`) through Resend once
  `RESEND_API_KEY` and `EMAIL_FROM` are set; until then staff can read them on
  the Emails screen. Practice emails carry "[Practice]" in the subject. The
  emails of orders the practice night made up (`note = 'practice'`) are
  never sent, whatever keys are set: their addresses are invented. The
  cancel and reset links in a stored email are blanked out
  (`hideOldEmailLinks`) once it has been sent, has been given up on, or is a
  day old. On a practice site that sends no email they stay whole for a day,
  so an admin can follow them from the Emails screen.
- Opening hours are two-way with Square (`src/server/square-hours.ts`): saved
  hours are sent to Square, Square's are pulled in, and a failed send is
  remembered and retried. Sending only happens with Square keys present.
- `/api/health` says whether the site can reach its database and, if not,
  what kind of problem it is (wrong password, unreachable address, placeholder
  left in). It never sends the address, a name or the password. Vercel has no
  IPv6, so the address must be Supabase's Shared pooler in Transaction mode
  (`...pooler.supabase.com:6543`), not the direct or dedicated pooler one.
- A new member of staff must choose their own password at first sign-in;
  changing a password signs out that person's other devices. A customer who
  forgot theirs gets an emailed link (`requestPasswordReset`, `resetPassword`
  in `auth.ts`): one hour, one use, stored only as a hash.
- Each table's printed code opens `/t/b2?k=<key>`, and the counter's
  `/counter?k=<key>`. The keys are worked out from one secret beside the
  settings (`src/server/table-keys.ts`), and an in-person order without the
  right key is refused, so only someone who scanned a code can order for that
  table. "Make new codes" on the Table codes screen changes the secret and
  every printed code stops working. The phone keeps the key
  (`src/components/order/table-key.ts`) because the order pages rewrite the
  address between steps.
- Words on screen are for restaurant staff and customers, not developers:
  plain English, no jargon.

## Commands

- In a Claude Code cloud session everything below is ready when the session
  starts: `.claude/hooks/session-start.sh` starts Postgres, makes the
  `macks_dev`, `macks_test` and `macks_e2e` databases, installs the packages,
  sets `DATABASE_URL` to `macks_dev` and makes it a practice database with
  logins `david`, `bob`, `jodi` and `kitchen` (password `macks-dev-1`). If a
  command says the database is not there, run the script again:
  `CLAUDE_CODE_REMOTE=true .claude/hooks/session-start.sh`. A session needs
  only this repository: no keys, no Supabase or Vercel access, no Mac.
- `.claude/settings.json` lets the everyday commands below (npm, the tests,
  the local database, git commit and push) run without asking. The owner
  approved that list; a forced push still asks. Do not widen it without him.
- `npm run dev`: local server. Outside a cloud session it needs a database:
  `service postgresql start`, then
  `export DATABASE_URL=postgres://postgres:postgres@localhost:5432/macks_dev`,
  `npm run db:migrate`, and once
  `node scripts/practice-setup.mjs --password macks-dev-1`.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`: run all
  four before committing; CI runs the same. `typecheck` first writes the
  route types (`next typegen`), which `LayoutProps` and friends come from. `npm test` uses the local
  `macks_test` database (or `TEST_DATABASE_URL`) and wipes it.
- `npm run test:e2e`: the browser tests in `e2e/` (see `e2e/README.md`). They
  build the site, start it on port 3210 and wipe the `macks_e2e` database. A
  server left running on 3210 is reused, so stop it after changing code
  (`fuser -k 3210/tcp`). Run them before merging anything that touches
  ordering, the board or the staff screens; CI runs them as the `browser` job.
- `node scripts/add-login.mjs`: the first admin login on a new database.
  `node scripts/practice-setup.mjs`: turns an empty database into a practice
  site (it refuses one that holds real card orders).
- Getting a change onto the practice site is one step: push to `main`.
  Vercel runs `vercel-build`, which first applies any new file in
  `db/migrations/` to the site's database (`scripts/migrate.mjs`, as
  `macks_site`) and then builds. If a migration fails the deploy fails and
  the old version stays up. So a migration must leave the version that is
  already running able to work until the new one takes over (add before you
  remove). Do not apply migrations to Supabase any other way: tables made by
  another login would not belong to `macks_site`. Preview builds have no
  database set and skip the step; never give them the practice or live
  `DATABASE_URL`.
- After a push, check `https://macks-pizza.vercel.app/api/health` reads
  `"database":"ok"`.
- The tour is `src/components/staff/tour/`: `chapters.tsx` is what it
  teaches (steps as data: the screen, the words, what to point at, how to
  tell the person did it), `Tour.tsx` draws the card and the ring and keeps
  the place in the browser (`localStorage`, key `macks.tour`), `dom.ts`
  finds and presses the real buttons. It blocks nothing: the person uses
  the real screens underneath. It runs on a stopped pretend Friday
  (2027-07-09, 6:15 PM, "steady") and follows two made-up customers: one
  who phones and one who orders online (`sendPracticeOnlineOrder` in
  `src/server/simulator.ts`, the `onlineOrder` practice action; that order
  has a confirmation email and a record like a real one, so the Emails and
  Orders steps have something to show).
  - Everyone shares the one practice site, so a tour takes its customers
    from `casts` in `src/lib/tour-cast.ts` (Rivera and Dana Whitman first;
    the third name, `guest`, is on the online order the last chapter
    places for someone who taps "Order one for me").
    Starting the tour clears the evening only when nobody else's tour is
    under way on it (set up in the last two hours, with another pair's
    orders on the board); otherwise it joins that evening under the next
    pair nobody has used. `start` in `Tour.tsx` decides. Never give a cast
    a surname from `LAST_NAMES` in the simulator.
  - Leaving the tour keeps the place (`paused`), and the welcome choice and
    the Tour screen offer to pick it up again. A chapter started from the
    Tour screen's list is `solo`: at its end the tour stops and offers the
    next chapter. While the welcome choice is up the card is not drawn
    (`hold`).
  - A step on another screen takes the person there itself. Only someone
    who wanders off mid-step sees "This step is on the Settings screen"
    with one button back.
  - A step in two halves (tap it, then tap it again; type it, then Save)
    is one step: `half` says when the first half is done and the card then
    shows `halfText`; its button does both halves with a pause between
    (`BETWEEN_MS`) so the person sees each. If such a step changes the
    practice site and undoes it (`tidy`: a closed pickup time, paused
    ordering, mushrooms sold out, the employee view), the tour puts it
    back itself when the person leaves halfway. The one change that spans
    two steps, Friday's limit, uses `leaves` and `restores` the same way.
    Nobody must ever find the practice site with online ordering off.
  - The card keeps clear of what it points at, of a bigger thing a step
    names with `avoid` (the whole order, the whole Settings section), and
    of the row of screens. On a phone, where it can only sit over the
    target, it slides the page once so the target is just above it. A
    step with `when` is left out where it makes no sense (Side by side on
    a phone).
  - A step about an order's panel has `reveal`: the tour opens the panel
    once if it is not open, and if the person then closes it the card
    offers a button rather than opening it over and over.
  - The steps find things by class names and button words, so after
    renaming a button or changing a screen, run
    `npx playwright test e2e/tour.spec.ts`: it takes the whole tour by hand
    and fails where a step no longer notices or the card covers the button.
    When a screen gains something staff must know, add a step, but keep
    the tour short: the owner found 59 steps too many.

## Still to do

Needs the owner (he enters keys himself, never in chat):

- The Square Sandbox keys are in Vercel (`SQUARE_ACCESS_TOKEN`,
  `SQUARE_APPLICATION_ID`, `SQUARE_ENVIRONMENT` unset), so the practice site
  takes Square's test cards (4111 1111 1111 1111 with any CVV; CVV 911 is
  declined), not the pretend card.
- For go-live: a second Supabase project for live data, production Square
  keys, an email service (Resend) with a from-address on the restaurant's
  domain, the domain pointed at Vercel, a paid Vercel plan (the free one is
  for personal, non-commercial sites), a read of the terms and privacy
  pages, and the owner's sign-off before any real payment.
- The domain `mackspizzaofstoneharbor.com` is managed at Network Solutions
  (sign in at networksolutions.com/ipage). The account began at Verio, was
  moved to iPage and then to Network Solutions; the owner found this on
  December 10, 2026. The public record does not show it: it lists Tucows as
  registrar and `ns1.verio.com` / `ns2.verio.com` as name servers. It
  renews May 12, 2027 and is in the owner's uncle's name. The old sign-in
  works there (the owner signed in on December 10, 2026).
  Public DNS that day: `www` is a CNAME to DineEngine, the bare domain
  points at an old Verio/iPage host, and there is an MX record
  (`mx.mackspizzaofstoneharbor.com`) with an SPF record, so mail at the
  domain may be in use. Find out before changing name servers or moving
  the domain. Going live needs only the `www` and bare-domain records
  changed; moving the domain to another registrar is optional.

Not yet proven or built:

- Square was run in test mode on the practice site on December 9, 2026 and
  worked without changes: the card form, a charge with a tip and itemised
  order, a part refund, a cancel with the rest refunded, a declined card
  (clear message, no order left behind), and opening hours sent to Square
  and copied back. Not yet run against Square: looking up a payment after a
  lost answer (`findPayment`), and anything with production keys.
- Sending email for real, and trying the pages on real phones and tablets.
- The new website design (see Decisions).

## Layout

- `src/app/(site)/`: public pages. `src/app/staff/`: staff screens.
  `src/app/api/`: everything the screens ask the server.
- `src/components/`: shared pieces (header, footer, menu board);
  `src/components/staff/`: the order board and staff pieces
- `src/components/order/`: the customer ordering pages (menu, pie builder,
  cart, checkout, card forms, order status, account)
- `src/lib/`: ordering logic with tests beside it
- `src/server/`: database, sign-in, orders, payments, practice night
- `db/migrations/`: the database schema. `scripts/`: set-up scripts
- `e2e/`: browser tests that play out a night at Mack's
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

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
