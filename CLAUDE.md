@AGENTS.md

# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen display for a family pizza restaurant at
8301 3rd Avenue, Stone Harbor, NJ. It replaces a site built on DineEngine,
which the family found hard to edit and impossible to customise.

The owner directs the work and Claude writes and maintains the code, so favour
simple, conventional code over clever abstractions, and keep this file current
when a decision changes.

## The business

- Seasonal beach-town restaurant: opens around late April, closes around early
  November, fully closed in winter. Weekends only in spring and autumn, seven
  days a week from Memorial Day to Labor Day.
- Square is the point of sale and takes all payments.
- The main goal is saving staff time, especially in the understaffed shoulder
  season.

## What we are building

1. Public website: home, menu, family story, photo gallery, home-bake
   instructions, hours and location.
2. Online ordering for pickup, paid by card through Square.
3. Table ordering from a phone via QR code, switched on only when short-staffed.
4. Kitchen display (KDS): a browser page for desktop, tablet or phone.
5. A "closed for the season" mode with the reopening date.

Only the project foundation exists so far. The ordering and KDS requirements
have not been written down yet; ask the owner before designing them.

## Decisions

- One repository and one Next.js app. The site, ordering and KDS share the
  menu, order types and Square integration, so splitting them would only add
  overhead. The KDS will live under its own route behind a staff login.
- The menu lives in `src/data/menu.ts`, not in Square. Each specialty pie is
  defined once and offered in three sizes (Large, My Pie, Gluten Free). Square
  stores each pie once per size; mapping to Square item IDs comes with ordering.
- Prices are stored in cents and include sales tax.
- Keep the look of the previous site: navy, cream and charcoal, vintage family
  photos, serif type. The layout and code are our own.

## Commands

- `npm run dev`: local server
- `npm run lint`, `npm run typecheck`, `npm run build`: run all three before
  committing; CI runs the same.

## Layout

- `src/app/`: pages (App Router)
- `src/data/menu.ts`: menu, toppings and prices
- `public/brand/`: logos
- `docs/reference/`: source documents from the family (printed menu, menu
  details)
