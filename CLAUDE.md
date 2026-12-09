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
   instructions, hours and location. Home, menu and home-bake pages exist.
2. Online ordering in three modes (see below), paid through Square.
3. The order board: a live browser page that replaces the shared Google Doc
   the kitchen uses today, on desktop, tablet and phone.
4. A staff screen for entering phone orders and controlling pickup times.
5. A "closed for the season" mode with the reopening date (`src/data/site.ts`).

The owner wants a working demo well before the April opening so the family
can try it.

## How ordering works

From the family's requirements (`docs/reference/ordering-requirements.docx`).
Not built yet; confirm the open points with the owner before designing.

Today every order is typed into one shared Google Doc that all kitchen
devices watch. The doc is a list of five-minute blocks (11:35 to 9:20). Each
pie is one line of shorthand ("P 1/2 pep", "Mp ga"); the last line of an order
carries the time, name or table, and amount due. Staff stamp each pie IN (in
the oven) and OUT (done). The new board must keep this look and speed, with
online orders arriving by themselves.

Three order modes:

- Pick-up: online customers and phone orders entered by staff. Has a name and
  a time chosen from the times on offer. Staff may give any time, even a full
  one. Online orders pay by card; phone orders pay at pickup.
- Dine-in: ordered from the table. Has a table number and no time choice; it
  appears on the board five minutes after it is placed. Paid at the end of
  the meal, after which the table clears for the next party.
- Walk-in: ordered at the counter to take away. Same five-minute rule, table
  is "counter", paid when ordering.

Pickup capacity, per five-minute block, with both numbers set by staff:

- Maximum pickup pies (for example 20): an order that would push a block past
  the maximum moves to the next block.
- Minimum pickup pies (for example 15): orders normally each take their own
  minute within a block; once all five minutes are taken, online orders share
  minutes until the block reaches the minimum.
- Staff can remove individual times from what online customers are offered.

Seating: booths b1-b4, tables t1-t4, outside o1-o4.

Shorthand: p pie, mp My Pie, sl slice; pep, mush, xch, on, gp, sge, rob
(broccoli rabe), brocc, g, s (seasoning), chick, mb, rrp, spin, bo, ric, tom,
sdt, anch; bw, ww, rg, ws, gn, mm, oc, ga, sb, tc, rc (red Crest), wc (white
Crest); wd well done, OL online order.

## Decisions

- One repository and one Next.js app. The site, ordering and KDS share the
  menu, order types and Square integration, so splitting them would only add
  overhead. The KDS will live under its own route behind a staff login.
- Square is the authority on prices. The menu's structure lives in
  `src/data/menu.ts`. Each specialty pie is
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
- `src/components/`: shared pieces (header, footer, menu board)
- `src/data/menu.ts`: menu, toppings and prices
- `src/data/site.ts`: address, phone, hours and season settings
- `public/brand/`: logos
- `public/photos/`: family and food photos
- `docs/reference/`: source documents from the family (printed menu, menu
  details, ordering requirements)
