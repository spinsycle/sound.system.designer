# The Brief learns everything (1.22)

The Brief (a local Ollama model turning words into a design) now knows the features added since 1.4. The model still only names parts and sizes; the app's calculators judge every answer, and a strict validator refuses anything outside the app's ranges.

## Optional settings

Every new setting is optional. A brief that does not ask for it is answered exactly as before, with the app's defaults. A brief that does ask gets it:

- **Ports:** round, rectangular, or a slot along a wall; whether the app sizes the port for air speed (the default) or keeps the model's size.
- **Box:** losses (QL), fibre fill, the driver layout (columns, magnet inside or outside, push-pull, firing down at the floor), a passive radiator's area, compliance and mass, a transmission line's or TQWT's kind, stuffing and length.
- **Horns:** folded by hand, with the number of legs, the box depth and the fold style (stepped, or tapered for a scoop). Left out, the Build page folds a long horn or a scoop itself, as in 1.20.
- **Build:** bracing, a trapezoid or tapered tower shape and its taper, a double baffle: per band on the PA page, for the cabinet on the home speaker page, bracing and double baffle for a car box.
- **Crossover:** the alignment and order of the PA and home speaker crossovers (Linkwitz-Riley 4 when left out).

The prompts tell the model plainly which words mean which setting ("slot port", "fires down", "double baffle", "tapered tower", "3rd-order Butterworth" and so on): without that, a small model tended to leave optional settings out.

## Your own drivers

The drivers you added on the Drivers page (not the generic classes; favourites first, at most 40) are offered to the model by name, each page only the kinds that suit it: woofers, midranges, full-range and coaxial drivers for a speaker's woofer group, tweeters for its tweeter group, subwoofers and woofers for a car sub, woofers and coaxials for car fronts. The model uses one when the brief asks for it by name or for "my" drivers. A design keeps a copy of the driver, as Use in design does.

The Brief no longer accepts a "custom" driver: the schema never offered it, so the model may not invent a driver's numbers. A real driver comes from the database.

## The Crossover page

The Crossover page has a Brief of its own. Its drivers and number of ways stay the page's; the model chooses active or passive, the alignment, order, active topology, E-series and crossover points. Combinations that cannot be built (a passive network above order 4, an even-order Chebyshev passively, an odd Linkwitz-Riley) are refused and asked again. The table compares the sum's ripple, the group delay peak, and the stages or parts; Load sets them, Undo brings back what you had.
