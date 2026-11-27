# Price list and Estimate / Invoice (1.21)

## Price list

**Price list** in the sidebar opens one price list for every project, kept on this computer (browser storage in the web build, the app's own storage on the desktop). **Export price list** and **Import price list** move it between computers as a `.ssd-prices.json` file. The app ships no prices: every price is yours, and an empty one means no price.

- **Money:** the currency symbol shown before amounts, and the default sales tax %.
- **Your business:** name, address and contact, and a logo (any PNG, JPEG, WebP, GIF or SVG; since 1.42.1 a large one is scaled down to 600 x 240 pixels), printed at the top of every estimate and invoice.
- **Sheet goods:** priced per sheet, by thickness and size. The bill of materials' sheet line takes the sheet whose thickness (to 0.5 mm) and size (to 1 mm, either way round) match the Build page's. Thinner stock bought by area, such as an outer baffle of its own thickness, is priced per m2 from the sheet of that thickness.
- **Parts and supplies:** round port tube per m (each tube priced by its length), terminal cups, speaker wire per m, wood screws per 100, wood glue per bottle, damping per m2, line stuffing per kg, driver gasket per m, wall damping sheet per m2, car power and ground cable per m, fuse and holder, and crossover capacitors, inductors, resistors, op-amps and the board.

A driver from the database is priced from its own **Price (each)** on the Drivers page. A generic class driver has no price; type one on its invoice line.

## Estimate / Invoice

**Estimate / Invoice** in the sidebar makes the paperwork for the current project; it is saved with the project (project file version 5; older files open with an empty estimate).

- **Lines** come from the Build page's bill of materials, priced from the price list. The bill of materials gains a **Speaker wire (inside the cabinets)** line: one twin run per driver, the box height plus its depth. **Add the Crossover page's parts** adds the crossover's parts by kind plus one board; a Crossover project's invoice holds only those parts.
- **Change any line:** description, quantity, unit price, Taxable, or Show (a hidden line stays on screen, dimmed, and leaves the printed copy). Changes are kept by the line's name while it stays in the bill of materials. **Undo my changes to the material lines** clears them.
- **Add a line** for anything else, and **Add labour** for hours at a rate (not taxable unless ticked).
- **Totals:** the subtotal of the shown lines; sales tax on the taxable lines only, rounded once to the cent; then the fees (delivery, card fees), which are not taxed; then the total. All amounts are whole cents.
- **Estimate** or **Invoice** switches the title, and Valid until or Due. The date defaults to today and the due date to 30 days on. The tax % defaults to the price list's.
- **Print or save as PDF** prints the invoice alone: logo, business block, title, number, dates, Bill to, lines, totals, notes and terms. **Download CSV** writes the shown lines and the totals.
