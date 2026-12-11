# Ordering Rules, Shorthand & Product Decisions

Source: family requirements (`docs/reference/ordering-requirements.docx`) and owner answers on December 9–11, 2026. Logic lives in `src/lib/` (`pickup-times.ts`, `pricing.ts`, `shorthand.ts`, `order-check.ts`) and is applied by `src/server/orders.ts`.

## The business

- Family pizza restaurant at 8301 3rd Avenue, Stone Harbor, NJ, replacing a DineEngine site.
- Seasonal beach town: opens around late April, closes around early November, fully closed in winter. Weekends only in spring and autumn; seven days a week from Memorial Day to Labor Day.
- Square is the point of sale and takes all payments (one location, `2X82K8K5FFDJT`). Prices include New Jersey sales tax (6.625%), stored in whole cents.
- Main goal: saving staff time, especially in the understaffed shoulder season.

## Order board & three order modes

Today every order is typed into one shared Google Doc that all kitchen devices watch: five-minute blocks (11:35 to 9:20), one shorthand line per pie (`P 1/2 pep`, `Mp ga`), last line carrying time, name or table, and amount due. Staff stamp each pie IN (in the oven) and OUT (done). `/staff` keeps this look and speed, with online orders arriving by themselves.

1. **Pick-up:** Online customers and phone orders entered by staff. Has a name and a pickup time to the minute. That minute is the customer's "number" (required to pick up). Online orders pay by card; phone orders pay at pickup. Staff may give a phone order any time, even one that is taken or full.
2. **Dine-in (`/t/<table>`):** Has a table number and no time choice. Today staff take the order and the party pays at the register or on a Square terminal at the table; later customers can order/pay from their phone.
3. **Walk-in (`/counter`):** Ordered at the counter for takeout; table is `"counter"`. Cash always means ordering face to face.

## Timing & block rules (all staff settings)

- Online customers choose a five-minute block starting no sooner than 10 minutes from now. When placed, the order gets the first free minute in that block (choose 5:15, get 5:16 if 5:15 is taken), and the customer is told that number. If the block filled up meanwhile, the next block is used.
- Every pie counts toward a block's maximum: pickup, dine-in, and walk-in, with Large, My Pie, and Gluten Free each counting as 1. A pickup order may not push a block past the maximum.
- Defaults for pies per block: Monday–Thursday 10, Friday–Saturday 20, Sunday 15 (editable in Settings).
- Each pickup order normally holds its own minute (five orders per block). If those total fewer than the sharing threshold (15 on weekends), online orders share minutes until that threshold is reached (owner confirmed Dec 10, 2026). On screen these settings are called **"Most pies"** and **"Share numbers until"** (never "minimum"). Orders sharing a minute are tagged **`SHARED, ASK NAME`** on the board, and customers are told to give their number and name.
- Dine-in and walk-in orders ignore the block maximum and are slotted 10 minutes from now (requirements doc said 5; owner chose 10; it is a setting).
- Staff can remove individual five-minute blocks from what online customers are offered.

## Shorthand & seating

Staff type phone orders in kitchen shorthand; `shorthand.ts` turns each line into a priced order.

- Pies typed on one line split at each `/` (`entryLines` in `shorthand.ts`, shared by board preview and server), with or without spaces around `/`, while `1/2` and `1/4` stay whole.
- The reader never refuses a line: unknown words become the customer name or a note.
- Unpriced combinations (quarters) are estimated and flagged for staff; a staff-typed amount (`$56`) overrides ours.
- Ricotta and garlic on a white pie are not charged.
- **Seating:** booths `b1`–`b4`, tables `t1`–`t4`, `c1`–`c4`, outside `o1`–`o4`.
- **Tokens:**
  - Sizes/types: `p` (large pie), `mp` (My Pie), `sl` (slice), `gf` (gluten free pie)
  - Cooking/cheese: `wd` (well done), `lite wd` (lightly well done), `lt chz` (light cheese), `OL` (online order)
  - Toppings: `pep`, `mush`, `xch`, `on`, `gp`, `sge`, `rob` (broccoli rabe), `brocc`, `g` (garlic), `s` (seasoning), `chick`, `mb`, `rrp`, `spin`, `bo`, `ric`, `tom`, `sdt`, `anch`
  - Specials: `bw`, `ww`, `rg`, `ws`, `gn`, `mm`, `oc`, `ga`, `sb`, `tc`, `rc` (red Crest), `wc` (white Crest)
  - White pie garlic/seasoning pairs: `yy` (both), `yn` (garlic only), `ny` (seasoning only)
  - Free text examples: `cut in 10`, `quarter broc quarter mb`, `to go`

## Agreed product decisions (December 9–11, 2026)

### Online ordering

- **Tips:** Optional at checkout, nothing pre-selected: 10%, 15%, 20%, or custom.
- **Confirmation:** On screen and by email (dedicated shop email for online orders; SMS may come later).
- **Pre-ordering & limits:** Up to 7 days ahead; max 10 pies per online order (larger orders told to call).
- **Halves & quarters:** Toppings can go on whole pie or either half. Half specials are allowed online: each half costs half of what that whole pie would (e.g., half special on a plain large is $28 + half of the $12 difference = $34). Quarters stay phone-only and are flagged for a price check.
- **Canceling:** Customers can cancel online with an automatic refund until a cut-off before pickup time (setting, 2 hours default). After that they must call.
- **In-person only:** Slices and fountain drinks are never sold online.
- **Gluten free notice** (`glutenFreeNotice` in `src/lib/order-check.ts`), shown on the menu beside Gluten Free, when added to cart, and on confirmation:
  > "Made in a kitchen that uses wheat flour. We cannot guarantee it is gluten free or safe for celiac disease."

### In-restaurant ordering

- Built in full (`/t/<table>`, `/counter`) but not a launch priority.
- Admin switches: table ordering on/off, counter ordering on/off, and whether guests may pay on their phone or must pay at the Square reader (owner's boss Bob decides).
- On screen always call these **"Table ordering"** and **"Counter ordering"** — never "phone ordering" (to the family, a phone order is a customer who calls).

### Staff & roles

- Kitchen devices share one kitchen login (`kitchen`) that stays signed in.
- **Employee:** View board, stamp IN/OUT, enter/change/cancel orders, remove pickup blocks from online ordering, mark items sold out.
- **Manager:** Everything above plus hours, pies per block, and lead times.
- **Admin:** Everything above plus refunds, logins, table/counter switches, season mode, and reports.
- **No printing:** Online orders appear on the board only.

### Visual design (parked until redesign)

- Keep the current look (navy, cream, charcoal — no light blue — vintage family photos, serif type) until the family chooses a new direction (replacing the DineEngine-like look before go-live). Keep colors, type, and shared chrome centralized in `src/app/globals.css` and `src/components/`.
- Typefaces: **Merriweather** (headings) and **Source Serif 4** (body, chosen Dec 10, 2026 over IM Fell DW Pica), loaded from local files in `src/app/fonts/` via `next/font/local` — never `next/font/google`.

### Practice site & hands-on tour (Dec 11, 2026)

- Named logins: David King (`david`), Bob Moloney (`bob`), Jodi Adamchak (`jodi`), plus `kitchen`. In practice mode admins can switch views between customer, employee, manager, and admin.
- Shared public practice sign-in: username `mackspizza`, password `password` (admin). Printed on the practice sign-in screen. `loginStaff` in `src/server/auth.ts` **must refuse `mackspizza` outright on a non-practice database**, repair/create it on a practice database, and disallow password changes. Never add it to `scripts/add-login.mjs` or a migration.
- Owner UX decisions to keep:
  - Practice sign-in is **one form** with `mackspizza` / `password` pre-filled and one **Sign in** button (no second button beside it).
  - Welcome choice ("Take the tour" / "Go straight to the board") highlights on tap, then requires **Continue** (never acts immediately on tap).
  - Each tour step has **one way forward**: interactive steps have an action button ("Do it for me" / "Type it for me") that drives the real screen and advances automatically (falling back after `DONE_FOR_YOU_MS`); explanatory steps have **Next**. No separate "Skip".
  - Plain American wording with contractions as people talk: "a customer named Rivera calls", "canceled", "pick up", "takeout", "username", "temporary password", "check the box". Buttons describe the action ("Turn sound on"), not the state.
  - Tour is tightened to 38 steps in 11 chapters (~15 min), in chronological service order (order, callback, oven, pay, hand over), switching screens automatically, with solo chapters stopping at chapter end to ask whether to continue.
- Tour implementation (`src/components/staff/tour/`):
  - `chapters.tsx` (steps as data), `Tour.tsx` (card/ring + `localStorage` key `macks.tour`), `dom.ts` (real DOM clicks). Runs on stopped pretend Friday (`2027-07-09`, 6:15 PM, "steady") using `casts` in `src/lib/tour-cast.ts` (never pick a surname from `LAST_NAMES` in `src/server/simulator.ts`).
  - Shared practice site handling: starting the tour clears the evening only if no other tour is active within the last 2 hours; otherwise joins under the next unused cast pair.
  - Leaving keeps state (`paused`); solo chapters use `solo`; welcome choice hides card (`hold`); two-half steps use `half`/`halfText`/`BETWEEN_MS`; mutations undo themselves via `tidy` or `leaves`/`restores` so online ordering is never left off; positioning uses `avoid`/`when`/`reveal`.
  - After renaming any staff button or changing a staff screen, run `npx playwright test e2e/tour.spec.ts`.
