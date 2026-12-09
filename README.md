# Mack's Pizza of Stone Harbor

Website, online ordering and kitchen display for Mack's Pizza, 8301 3rd Avenue,
Stone Harbor, NJ.

## Status

The public pages exist: home, menu with a size selector, and home-bake
instructions. Online ordering and the kitchen order board are not built yet.
See `CLAUDE.md` for the plan, the ordering rules and the decisions so far.

## Running it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000.

## Open questions

Prices follow the live Square menu (April 2026). Extra topping prices are not
on the public menu and still need to be read from the Square catalog: My Pie,
Gluten Free, and half-pie toppings.
