# Mack’s Friday review · December 12, 2026

**Run a staffed practice shift next. Keep the current live process available.** The most useful change is the one a caller can hear. Enter the food and name, check the suggested wait, then read back the saved number. Nobody needs to count a block by hand.

## Where this round started

The family’s Word requirements, later owner notes and the existing board agree about keeping one line per pie, five-minute blocks, shorthand and individual IN and OUT stamps. Later instructions set the in-person lead to ten minutes. Friday and Saturday default to 20 pies. Other days differ. The old menu documents also disagree with one another. The [menu comparison](SHORTHAND.md) records each source and the prices retained from the December 9 Square snapshot. The historical shorthand examples available here were anonymized fixtures. There was no complete anonymized 2026 log in the checkout, so no parser accuracy percentage is claimed.

On the original build at 977148b, I started an isolated busy Practice Night and stopped it at 6:30 PM on Friday, July 9. The initial board had 249 tickets with 53 pies waiting, 15 in the oven and 512 out. Typing `P 1/2 pep 535 DUMMY ORDER` created a $31 ticket in the 5:35 block. The parser correctly read the time. The staff creation path accepted an explicit minute without validating the day, lead or service window. Changing the practice clock alone would never have fixed that. The original phone-width checkout also confirmed an order with a simulated card.

For a repeatable follow-up I set the same clock on a separate rehearsal with 24 tickets and 72 pies. Three successive 20-pie blocks were full. Four numbers in the 6:55 block were taken. Entry kept the food and name, offered 6:57 and saved #657 only after correction. Entering Jones without a minute gave the same offer before that save. Two online large pepperoni pies then fit in the same window with a shared number. These separate practice runs demonstrate the rules. Their ticket counts and wait times are not performance comparisons.

## What we exercised

[Open the six screenshot comparisons](review/friday.html). The images are embedded, and the HTML works without the application. The two sets of orders are synthetic. No production service, provider account or customer was used.

| Rehearsal | Result observed |
| --- | --- |
| 6:30, room in the first block | #640. A 6:33 call can start at #643, inside that block. |
| 19 of 20, then three pies | All three moved together to the next eligible block. |
| 20 of 20, then an in-person order | The booth and walk-in could still book ten minutes out. Subsequent callers saw the extra work. |
| All five minutes occupied | The lightest minute won, earlier on a tie. Above the sharing threshold the search continued. The board warned on both tickets sharing a number. |
| Competing for the last pie | Parallel database requests from two shoppers produced one paid order and one refusal. Mixed arrivals stayed within the automatic cap. A repeated staff request returned the same ticket. |
| Lost payment or order response | Checked same-key retries, new card tokens, stale claims, transaction failure after charge, browser reload, two checkout tabs, and incomplete payment lookups using practice or mock payments. |
| Two devices changing a ticket | A stale stamp and edit were rejected. Unchanged items kept their stamps. Phone additions, time changes, cancellation and an explicit over-limit approval were rehearsed. |
| Outage and paper fallback | The open board stayed readable. Stamps and Add were disabled. After reconnect the tablet saw another device’s stamps, clock advance and new order. Print emulation included uncollected all-out tickets and excluded canceled and handed-over orders. No physical printer was tested. |
| Customer devices | Chromium covered 320 × 568 touch and 390-pixel phones. A separate 375 × 812 practice checkout revealed an offscreen pickup number. After the fix the receipt opened at scroll position zero. Desktop checks used a 1366-pixel viewport. |

The final `npm run check` passed lint, type checking, 249 tests in 18 files and a production build. The 71 Chromium checks ran in three groups against the production build and a disposable Postgres database. All 35 staff, rush and shift tests, 30 customer and public-site tests, and six hands-on tour tests passed. The full browser run was split to keep the two-core development machine responsive. These are functional tests. The streamed preview, shared CPU and local database cannot measure the latency of restaurant devices on the hosted system.

## Simulated full Friday · December 14, 2026

Agents played customers, phones, kitchen and manager for a whole pretend Friday, using 20 pies per block and 5 to 6 minute bakes. This is what they reported. The scripts and result files weren't saved in this repository.

- All 434 accepted orders matched the final board, and all 705 pies went IN and OUT. The busiest block reached 24 pies, eight of them for people in the shop.
- Lowering the limit from 20 to 18 changed no pickup times in 12 replays. It does move a large order: a five-pie call with 14 pies already booked moved from 6:44 to 6:45.
- Turning online orders back on after a pause also reopens a block that staff had closed separately. The [shift card](OPERATIONS.md) tells staff to check for this. Fix it before a live shift.
- Suggested, not approved: a "busy dining room" control on the board that sets the limit to 18 and turns itself off after 30 minutes, and colors that show when a block is over its limit.

## Engineering and operations assessment

One Next.js app, static shells, local fonts, typed route handlers, pure pricing, a relational order ledger and versioned polling are a sensible fit for a single location. Keep the recognizable family photography, serif menu and navy kitchen board. Keep the day list, side-by-side mode, oven totals and quick entry. Test the current list and columns on physical stations before considering a dedicated oven-only or counter-only layout. A new dashboard would make the main job harder.

- **Call taker.** The toolbar quotes a single pie. Auto entry recognizes the customer, table or walk-in, prices lines, shows the actual wait and offers a correction. Staff can still pick an eligible future minute, deliberately overfill and add a callback number. See [the rules](ORDERING-RULES.md) and [shorthand](SHORTHAND.md).
- **Kitchen.** Polls check service date, settings and day version. Accepted tickets and holds count toward workload. Only confirmed orders become kitchen tickets. Concurrent edits and stamps recheck prior state. Look for changes after IN and check shared numbers by name. Only the single-order detail needs a callback number. Per-device hide and column preferences remain.
- **Counter.** All-out is a baking milestone. Done records handoff. New mixed-order wording avoids promising that the sides are packed. Register adjustments on changed card tickets need a human check. Record those separately. The sales report now explains that its total includes unpaid tickets. Check Square for actual collections.
- **Online.** The menu quotes one pie, then the cart. Choose a window and check the total, date and address before paying. A changed price or lost window requires another review. Receipt access is private. [Customer review](CUSTOMER-REVIEW.md) covers the journey and comparators.
- **Manager.** The board preserves its last loaded data on a connection failure. Print open tickets before losing service. Check incoming web orders through a second connection. Settings warn before recorded commitments are put outside the new hours. A direct Square hours import needs separate review. See the [outage and recovery card](OPERATIONS.md).

### Capacity and money

The service-day row serializes competing bookings. Re-read the clock, settings, holds, tickets and closures under that lock. Never split a ticket or quietly change a selected customer window. Write the pending ticket and all items before payment, release the transaction, then let one worker attempt payment. No browsing reservation is necessary. The actual charge attempt occupies the capacity. Multiple payment attempts using the same request key and details resolve to the same order. A changed payload cannot reuse it. Separate browsers with unrelated keys can still submit two intentional-looking orders.

A clear decline releases the hold. A lost response is uncertain. Check for the original payment before another attempt. A failed confirmation transaction stays recoverable. A failed email queue insert logs an incident without undoing payment. Provider delivery runs separately. Never infer a successful order from a URL. See [payment recovery](ARCHITECTURE.md) for real elapsed-time leases, refund handling and manual checks. Practice time drives service and stamps. Network timeouts, authentication, rate limits, audit creation times and recovery leases use elapsed or wall time so pausing or fast-forwarding practice cannot expire a financial lock.

## Prioritized backlog and release gates

### P0 · Before taking live orders

- [ ] Compare current register prices, half toppings, specialty variants, takeout-only drinks, availability and tax-inclusive totals against a signed menu. Compare the Square itemized receipt and tips for the same cart. Keep the catalog snapshot until approved.
- [ ] Use an authorized Square Sandbox account to verify token replacement, ambiguous payments, account and guest recovery, decline cleanup, cancellation and refund completion. Automated Square tests use a controlled substitute. There is no webhook receiver. No duplicate or delayed webhook delivery has been demonstrated. Add signed, deduplicated event processing or an approved scheduled reconciliation process, alert on aged holds, uncertain refunds and email queue failures, and rehearse an outage with no traffic. A pending refund is not proof of settlement.
- [ ] Separate live infrastructure and credentials from Practice. Confirm the database owner, row security, migration compatibility, restore access and alert routing. Run the [restore drill](OPERATIONS.md). Existing development Docker port publication on the VPS needs owner review. The new loopback default does not repair a running container. External reachability is unverified.
- [ ] Run a staffed shadow shift using actual tablets, oven distance, printer, register and backup connection. Measure submit-to-board and stamp propagation during a rush. Confirm late-order policy, manager handoff, handling of excess capacity, and a safe stop for web, counter and table orders. No personal or card data in rehearsal.
- [ ] Review access to email history, customer search, receipt links, long-lived kitchen sessions and logging. Verify practice recipients, privacy copy, recovery links and retention before entering real contact information. Keep staff permissions unchanged pending owner review.

### P1 · Next product decisions

- [ ] Should a ten-minute lead mean ten displayed shop minutes or at least 600 seconds? Current behavior uses the displayed minute. For a hard elapsed minimum, round partial minutes up in every channel together.
- [ ] Set a family-approved cap for unusually large side-only orders and decide whether very large orders need more lead. A pie cap alone permits unrealistic salad quantities. Recommend routing exceptional quantities to a phone call. Keep walk-in and table pies in workload, as in the later implementation.
- [ ] Decide how to record a changed paid total and past paper orders. Keep register reconciliation and an audited manager correction separate from ordinary Add. Retain admin-only card refunds. Agree how the counter handles all-out tickets with missing sides.
- [ ] Test real iOS and Android keyboards, autofill, wallet and bank challenges. Rehearse missed printer output, forgotten sound, staff session expiry, two people changing sold-out items and changes imported from Square. Consider conflict detection for simultaneous settings changes.
- [ ] Add an anonymized holdout set of real shorthand and measure wrong-food, name, quantity and price errors separately. Ask which unfamiliar terms should stop entry. Preserve explicit names and notes for ambiguous words.

### P2 and future

- [ ] Compare an oven-focused view and a handoff view with the current board in a training session before replacing any workflow. Try one quiet due-soon signal and a visible count of missed online arrivals. Benchmark polling payloads and slow connections before changing transports.
- [ ] Evaluate consent, suppression, delivery reporting, retention, costs and registration before enabling transactional SMS. [Messaging research and local rehearsal](MESSAGING.md) cover Twilio, Telnyx, email recovery and a possible caller lookup. No sender is enabled.
- [ ] Defer phone-system integration, customer history, forecasting and additional vendors until order integrity, recovery and the shop’s permission model are proven.
