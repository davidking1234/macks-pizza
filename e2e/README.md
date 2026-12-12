# Browser tests

These run the real site in a real browser against its own empty practice
database, and play out a night at Mack's:

- `night.spec.ts`: customers order and pay with the test card, the kitchen
  works the board, orders are cancelled and refunded, the report adds up.
- `busy-night.spec.ts`: the practice night that runs by itself (pretend
  customers and a pretend kitchen on a busy Friday).
- `order.spec.ts`: the customer's own pages clicked through: build a pie,
  check out, a declined card, cancel, an account, a table and the counter,
  on a computer and at a phone's width.
- `admin.spec.ts`: the staff screens and who may open which.
- `site.spec.ts`: the public pages, and how settings changes show on them.

Run them with `npm run test:e2e`. That builds the site, starts it on port
3210 and resets the `macks_e2e` database first (set `E2E_DATABASE_URL` to use
another local port with that same database name). The test database is wiped.

No real card, Square account or email is ever touched: the test database is a
practice site, which only takes the test card 4111 1111 1111 1111.

The staff mobile tests measure the actual input rectangle from an unfinished half topping through an over-capacity review. They cover 320–1280 CSS pixels, a short viewport to model typing, menu navigation, date changes, unsaved edits and lost connectivity. Also check a physical iPhone with Safari’s keyboard visible before launch. Desktop viewport emulation cannot reproduce the system keyboard or Safari toolbar transitions.
