# The driver database

![Drivers page](screenshots/drivers-page.png)

The **Drivers** button opens every driver the app knows: the generic classes (read-only, invented values) and your own. Your drivers stay on this computer; a project file carries its own copy of each driver it uses, so it opens anywhere.

- **Identity:** manufacturer, series and model are yours to enter; leave them as *Generic* when unknown. The name follows them unless you type one.
- **Numbers (datasheet units):** fs, Re, Qts, Qes, Qms, Vas, Sd, Xmax, Pe (RMS power), and the extended Le, Mms (incl. airload), Cms, Bl, Rms, sensitivity, Znom and Xmech; since 1.19 also power MAX, voice coils and ohms per coil (a 4+4 dual coil: Znom is worked out as the coils in series when not typed), voice coil diameter, nominal diameter, overall outside diameter, baffle cut-out (and oval height), mounting depth, bolt circle, mounting holes, flange thickness, frequency response range, weight, price and a part number. Lengths take mm, cm or inches as the datasheet writes them (5-1/2", 4.125 in), Vas litres or cubic feet (0.27 ft3), weight kg or lb. fs, Re and two of the three Q values are required. The third Q, Vas and Cms, Mms, Bl and Rms are worked out when left empty. A number outside its range, or Qts, Qes and Qms that disagree by more than 10 %, is refused.
- **Ready to use** means Vas, Sd, Xmax and Pe are known. An incomplete driver (a Driver Probe record, say) is kept until you finish it.
- **Search and filters:** words (all must match name, maker, series, model, notes, kind), favourites, ready to use, kind, maker, source, ranges of fs, Qts, Vas and cone diameter. Sort by any column.
- **Favourites** are green and sort first; generic drivers can be starred too.
- **Use in design** puts the driver into a PA band, a home-speaker slot or the car subwoofer. The driver pickers on those pages list your favourites and your drivers beside the generic classes. A design keeps a copy; **Update from the library** re-copies it after an edit.
- **Import CSV** (one driver per row; the template has every column), **Import a Driver Probe file**, **Import library** and **Export library** (a `.ssd-drivers.json` file; a driver with the same manufacturer, series and model replaces the old one and keeps its favourite).

**Car front speakers** take database drivers too (kind woofer, midrange or full-range; coaxial; tweeter). Enter the **cut-out** (width or diameter, and height for an oval) and **mounting depth** so the fit checks and the adapter ring use the real numbers; without them both are guessed from the cone and a warning says so.

**Mounting and 3D (1.19):** a driver's cut-out sets its baffle hole on every page, and its outside diameter, cut-out and depth draw it to size in the 3D view (a silver frame); anything missing is estimated from the cone (a grey frame, a hole 1.12 times the cone). The Build page checks that the basket and motor, plus 5 mm behind the motor, clear the walls, braces, dividers, ports and the other drivers, draws a clash red and says how much room is missing.
