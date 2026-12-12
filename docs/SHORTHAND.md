# Taking orders in kitchen shorthand

Read back the preview before promising the pickup number. Check the name, each pie, the price and the date. A preview does not reserve a time. Use the saved order for the final promise.

| Type this | Check the preview for |
| --- | --- |
| `P 1/2 pep Jones` | One large pie with half pepperoni, $31, next pickup for Jones |
| `P 1/2 pep 1/2 sge / Mp ga 715 De León` | A large half pepperoni, half sausage and a My Pie Glenwood Avenue, $58, requested 7:15 PM |
| `2 P / 2 salads 657 Jones (609) 555-0100` | Two large pies and two salads, $76, two pies of capacity, pickup 657 and a callback number |
| `Gf pep lt chz wd B1` | One gluten free pie with pepperoni, light cheese, well done, for Booth 1 |
| `P ww half no sge` | Wildwood with sausage left off half the pie |
| `Mp ws no mush / Water C3` | White Sand My Pie without mushrooms and a water for table C3 |
| `P for Tom White` | A traditional pie for a caller named Tom White. The words `tom` and `white` otherwise have kitchen meanings. |
| `P (box separately) 630 Jones` | The request stays beside the pizza. A note does not add a paid ingredient. |
| `P / 2liter diet coke` | A pie and a two-liter Diet Coke for the counter when using automatic detection |

## Ways to avoid mix-ups

- Use `/` between items. `P pep/Mp ga` works too. `1/2`, `½` and `half` all start a half. Put a second half marker before the toppings for the other side. Put whole-pie toppings first.
- Put the quantity before an item. `2 P` means two pies. `P 2` means a pie requested for 2 PM. Use `2:00` when a single digit could be confusing. The familiar `01` through `04` mean outside tables. Use `O1` through `O4` to make that obvious.
- Enter one time for the entire order. `657`, `6:57` and `6:57 PM` all mean the same thing. Without AM or PM, 11 means morning, 12 means noon and 1 through 10 mean afternoon or evening. A table gets its time from the restaurant clock.
- If a name could also describe food, put `for` before the name at the end of the line. After an explicit pickup time, the parser also treats Tom, White, Bo and Basil as names. Put toppings before that time. Some misspellings prompt a correction. Other unfamiliar words can still look like surnames, so always check the preview.
- Type an optional 10-digit callback number with spaces, dashes or parentheses. Never enter real contact details on the shared practice site. A callback number does **not** sign the customer up for texts.
- For a special kitchen instruction, put it in parentheses on the item. Use actual topping codes for paid extras. Keep `1/4` portions on phone orders and verify the price. An explicit amount such as `$56` overrides the calculated total. `pd` or `paid` marks payment at the register, so only use it after collecting.
- For the full code list see [Ordering rules](ORDERING-RULES.md). The parser runs locally in the preview and again on the server. Ambiguous times, conflicting tables, invalid quantities and some incomplete ingredients need a correction before saving.

## Menu reconciliation, December 12, 2026

Prices come from the December 9 Square catalog snapshot in the [menu data](../src/data/menu.ts). The earlier [printed menu](reference/printed-menu-2024-04-22.pdf) and [details document](reference/menu-details-2024.docx) are valuable for recipe names and options. They disagree on several amounts. Keep the Square snapshot until an owner compares the register to the current print run.

| Item | 2024 details | Printed PDF | App, tax included |
| --- | --- | --- | --- |
| Traditional large | $28 | $28 | $28 |
| White large | $30 | $32 | $32 |
| Traditional My Pie | $18 | $15 | $15 |
| Large special | $38 except Rio Grande $40 | $40 | $40 |
| My Pie special | $28 except Rio Grande $30 | Unlisted | $24 |
| Large topping, whole / half | $5 / $4 | $5 / unlisted | $5 / $3 |
| My Pie topping, whole / half | $4 / $3 | $3 / unlisted | $3 / $2 |
| Two-liter soda | $6 | $6 | $8 |

Gluten free uses the My Pie topping rates. A White Crest half keeps its white base for pricing, so ricotta on that half is included. The earlier $4 side of a topping and $1 side of dressing have no standalone entries in the snapshot. Verify availability and register price before adding either. No price was inferred for them.

The [original ordering notes](reference/ordering-requirements.docx) include glued shorthand such as `Pmush`, `Pws` and `3Salads`. The [tests](../src/lib/shorthand.test.ts) include existing examples and totals from the 2026 log plus new synthetic calls. The repository contains no full historical log for measuring a real-world recognition rate. Test any further employee variations with anonymous examples.
