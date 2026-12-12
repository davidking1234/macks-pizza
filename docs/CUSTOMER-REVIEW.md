# Ordering from a phone

## What customers need to know

The shop has an advantage on a small screen. Its old family photos, boardwalk names and the corner of 83rd and 3rd tell customers where they’re ordering from. Keep them, along with the navy type, cream background and guest checkout. The homepage now puts that location in the first line. The public menu shows both whole and half topping prices, describes how two halves are priced and carries the shop’s gluten-free notice when that size is selected.

A large traditional pie costs $28 and pepperoni on half adds $3. Half Traditional and half Boardwalk on a large pie costs $34 before extras. The online menu and the server use the same price list in `src/data/menu.ts`, based on the December 2026 Square catalog. Reconcile it against the current register before opening. An older printed price should never silently replace that list.

## From browsing to pickup

1. The ordering menu estimates pickup for one pie until there’s a cart. Then it asks for room for the actual pie count, including zero for sides alone. A customer can browse, see what each size costs, build two different halves, and change quantity or edit the pie before paying. A sold-out ingredient on a special needs to be removed explicitly. The server checks that too.
2. The wait uses restaurant time, including the simulated clock. Estimates refresh while the page is visible and when it comes back into view. If the next possible service is a later day, the customer sees the date. An estimate holds no space.
3. At checkout, tap **First available** or choose another open window. The first and last windows show only minutes within the lead time and operating hours. The selected date, window, address and total appear together above the payment button. If capacity disappears, the customer must choose again. Their typed details stay in place.
4. Submitting asks the server to check the quoted total, including tip, and reserve room for the whole order before charging. A price change requires a fresh review. A successful receipt shows a pickup number such as **657**, the exact time **6:57 PM** and the name reminder. The same number appears in the confirmation email. Only a server response can establish success. Pasting a success flag into a URL has no effect.
5. The order page shows kitchen progress. The kitchen’s OUT count tracks pies. It cannot prove that someone packed the salad, checked payment or handed over the bag. Keep final verification at the counter. The existing handoff rules still apply.

## When payment is interrupted

Stay in the same browser and choose **Check order status**. Reloading checkout also checks automatically. If it finds the order, the customer goes to that receipt without another charge. If payment is still being checked, call the shop before starting over on another device. Look up the order before re-entering it. A pending charge is never a customer confirmation.

The browser saves a random private checkout key for this cart until success or a confirmed refusal. The status lookup sends the key in the request body. No payment source or customer contact fields are saved with the key. A retry reuses it. Browsers with Web Locks can also keep two tabs from submitting the same cart at once. Storage-disabled browsers can lose this protection across a reload. A separate browser or device has no way to know about an uncertain attempt.

Treat the checkout key and the emailed link as private. New links put the receipt key after the URL fragment marker. The receipt sends it to the API in a header so routine request URLs omit the secret. Legacy links remain usable. Keep request bodies and private headers out of logs. Review the draft ordering terms and privacy notice before public launch.

## Product comparisons

[Square’s pickup settings](https://squareup.com/help/us/en/article/6866-in-store-and-curbside-pickup-with-square-online-store) separate preparation time, advance ordering, pickup capacity and per-order limits. Those are useful distinctions at Mack’s. Here, the scarce resource is pie capacity in a five-minute block. [Square’s ordering profile](https://api.squareup.com/help/us/en/article/8608-set-up-pickup-options-for-your-online-ordering-profile) also exposes timing during checkout. Mack’s shows an estimate sooner, alongside the menu, and repeats the selected window at payment.

[Domino’s Tracker update](https://ir.dominos.com/news-releases/news-release-details/dominosr-updates-its-iconic-industry-first-tracker-even-better) emphasizes a small number of clear stages and more detail as needed. Keep Mack’s three-step display and use actual item counts. Avoid adding a countdown that the kitchen cannot support.

## Rehearsal and remaining work

- `e2e/order.spec.ts` covers guest and account purchase, tips, declines, cancellations, counter and table ordering, a 320 × 568 touch checkout, a window that closes during checkout, an invented confirmation link, and a dropped successful response followed by reload. Use only the isolated practice database.
- Test the smallest physical iPhone the family uses and a common Android phone. Bring up the keyboard, edit a kitchen note, try autofill, hide and reopen the tab, then run a Square sandbox challenge. A touch viewport alone cannot validate the operating system keyboard, wallet, bank challenge, real email client or mobile network handoff.
- Check the new mixed-order wording at the counter. It reports pies out without promising sides are packed. Keep ready, paid and collected distinct. Confirm the printed menu’s takeout-only soda restriction for table ordering and whether a special can be ordered white beyond the Crest. Current online controls and printed wording differ.
- Verify receipt links survive any rewriting by the chosen email provider. Until payment recovery, refunds, receipt delivery and kitchen handoff have been rehearsed together, keep a human checking each exception.
