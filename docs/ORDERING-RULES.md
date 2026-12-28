# Ordering Rules, Shorthand & Product Decisions

Source: family requirements (`docs/reference/ordering-requirements.docx`) and owner answers on December 9–14, 2026. This page describes the local release candidate. See [Friday review](FRIDAY-REVIEW.md) for open decisions. Logic lives in `src/lib/` (`pickup-times.ts`, `pricing.ts`, `shorthand.ts`, `order-check.ts`) and is applied by `src/server/orders.ts`.

## The business

- Family pizza restaurant at 8301 3rd Avenue, Stone Harbor, NJ, replacing a DineEngine site.
- Seasonal beach town: opens around late April, closes around early November, fully closed in winter. Weekends only in spring and autumn; seven days a week from Memorial Day to Labor Day.
- Square is the point of sale and takes all payments (one location, `2X82K8K5FFDJT`). Prices include New Jersey sales tax (6.625%), stored in whole cents.
- Main goal: saving staff time, especially in the understaffed shoulder season.

## Order board & three order modes

Today every order is typed into one shared Google Doc that all kitchen devices watch: five-minute blocks (11:35 to 9:20), one shorthand line per pie (`P 1/2 pep`, `Mp ga`), last line carrying time, name or table, and amount due. Staff stamp each pie IN (in the oven) and OUT (done). `/staff` keeps this look and speed, with online orders arriving by themselves.

1. **Pick-up:** Online customers and phone orders entered by staff. Has a name and a pickup time to the minute. That minute is the customer's "number" (required to pick up). Online orders pay by card; phone orders pay at pickup. Staff may agree on a specific eligible pickup minute, even one that is taken. Exceeding capacity takes a separate confirmation.
2. **Dine-in (`/t/<table>`):** Has a table number and no time choice. Today staff take the order and the party pays at the register or on a Square terminal at the table; later customers can order/pay from their phone.
3. **Walk-in (`/counter`):** Ordered at the counter for takeout; table is `"counter"`. Cash always means ordering face to face.

## Timing & block rules (all staff settings)

- Use the clock at the shop in Stone Harbor, including the simulated clock on Practice Night. The day above the board is the day being booked. A phone order for another day uses that day’s hours. No new orders on past days. The clock works in whole minutes. At 6:30, even at 6:30:59, a ten-minute lead starts at 6:40. Do not promise a full ten elapsed minutes to the second.
- Each block runs from its yellow minute through the next four minutes. A 6:55 block holds 6:55 through 6:59. Start at the first block on or after opening plus the opening buffer. Stop at the last block starting at or before closing minus the closing buffer. Both buffers default to five minutes. Never use a minute at or after closing. If the lead ends at 6:43, check 6:43 and 6:44 before moving on.
- Every Large, My Pie and Gluten Free counts once, including table and walk-in pies. Salads and drinks use no pie space. A sides-only pickup still needs a number. Count completed tickets and active payment holds. Canceling releases the space. A pending checkout reserves capacity without sending the kitchen a ticket.
- Defaults for **Most pies** and **Share numbers until** are 10 and 8 Monday through Thursday, 20 and 15 Friday and Saturday, and 15 and 11 Sunday. Check Settings for changes. Pickup and in-person leads default to ten minutes each. The later family decision replaces the five-minute table lead in the original Word document.
- For a phone call, type `P 1/2 pep Jones`. Check the preview. Starting with the first eligible minute, skip a block if the whole order won’t fit. Never split it. Try unused pickup minutes in that block first. If all eligible minutes are taken, share only if the block has fewer pies **before this order** than the sharing threshold and the order fits the maximum. Pick the minute with the fewest pickup pies, breaking ties earlier. Tables and walk-ins do not claim numbers. **SHARED, ASK NAME** means check both number and name.
- In Auto, a name, callback number or pickup time means phone pickup and requires a name. A table code means dine-in. Bare items mean walk-in. Select Walk-in for a named counter order. Tables and walk-ins are due after the in-person lead during service today even in a full block. They increase the workload used for later calls. The kitchen must still be open when they are due.
- **How fast the kitchen is (Dave, Dec 14, 2026):** On a Friday night it can do 20 pies in a five-minute block, whatever the size (Large, My Pie or Gluten Free). Each pie bakes for about 5 to 6 minutes.
- **Wiggle room for here-pies (Dave, Dec 14, 2026):** 20 is a target, not a wall. When the shop is very busy, staff sometimes stop at about 18 pies to leave room for people eating in. Going to 21, 22 or 23 is also fine, because people in the shop shouldn't wait long. In the app today, a manager can lower **Most pies** in Settings.
- For a requested time type `P 715 Jones`. An exact time may share even above the automatic sharing threshold. If it exceeds the pie limit, talk to the kitchen, then choose **Review** and **Add over limit**. A past, too-early or out-of-hours time never qualifies for this override. Use the offered time or edit the request. No historical correction permission has been added.
- Tell callers the number from **Saved**. A preview does not hold a number. If another order takes it before saving, recheck the new suggestion. If there is no reply, keep the entry open and retry the same ticket. See the [outage card](OPERATIONS.md).
- Online customers pick an available window up to the configured advance limit. The same rules select an exact minute within it when they pay. If the window fills, ask them to choose again before charging. Closing blocks to online orders does not close phone orders. A wait estimate holds no space.
- Editing a pickup at its original time does not restart the lead. Increases recheck capacity without counting the old ticket twice. Moving a pickup rechecks the new time. Reopen handed-over tickets before editing. Check changes with the kitchen after IN. A changed paid ticket does not adjust a card charge. Compare its original payment, refunds and any register adjustments.
- Saving shorter hours in staff Settings warns about affected orders or holds. Review them individually. Saving hours never automatically moves, cancels or refunds a ticket. Check external Square hours changes separately.

## Shorthand & seating

Staff type phone orders in kitchen shorthand; `shorthand.ts` turns each line into a priced order.

- Pies typed on one line split at each `/` (`entryLines` in `shorthand.ts`, shared by board preview and server), with or without spaces around `/`, while `1/2` and `1/4` stay whole.
- Check the readback, especially names that look like toppings. Use `for Tom White` to make the name clear. Some conflicts block Add. See [shorthand examples](SHORTHAND.md).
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

## Product decisions through December 12, 2026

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
- **No automatic ticket printing.** Online orders appear on the board. Managers and admins can print a snapshot of open orders for emergency use.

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
