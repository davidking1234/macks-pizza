# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen display for Mack's Pizza, 8301 3rd Avenue,
Stone Harbor, NJ.

## Status

Project foundation only: a placeholder home page, the menu as structured data,
brand assets and CI. See `CLAUDE.md` for the plan and the decisions made so far.

## Running it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000.

## Open questions

Prices in `src/data/menu.ts` follow the live Square menu (April 2026). These
points are unconfirmed because the older documents disagree:

- Extra topping prices for My Pie ($3 or $4) and for Gluten Free (not written
  down anywhere).
- Whether half-pie toppings are still priced separately ($4 large, $3 My Pie).
- Two liter soda: $8 in Square, $6 on the printed menu.
- Whether side of a topping ($4) and side of dressing ($1) are still offered.
