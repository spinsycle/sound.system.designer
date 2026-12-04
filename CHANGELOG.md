# Changelog

Each release is tagged `good-<date>-v<version>` in this repository.

## 1.58.2 (2026-12-04)

- Fix: **Compare box types** and **Find drivers for this box** scrolled sideways in the left column, hiding columns. The tables now fit.
- Fix: on the **As built** charts the Design and Fitted curves were invisible (since 1.56). They are drawn now.
- No physics, spec or project-file change.

## 1.58.1 (2026-12-04)

- Fix: the 3D view now follows a big change of size (loading a taller or smaller starting point cut the box off or left it tiny until the page was reopened). The orbit angle is kept; small edits and drags do not move the camera.

## 1.58.0 (2026-12-02)

- Code health, no change in what the app does. `buildlist.ts` is cut from about 2,000 to about 1,500 lines: the home speaker's build and air-speed fit are now `speakerbuild.ts`, the car subwoofer's build and its front-speaker extras `carbuild.ts`; `buildlist.ts` re-exports their public functions, so no caller changed.
- Unused CSS audited: the nine class names with no literal use are all built at run time (comparison colours, band colours, chart overlays), so `styles.css` is unchanged.
- No physics, spec or project-file change. The 64 mutation entries for the moved code now point at the new files; all caught, after two new tests closed gaps they had (a passive slot shared by several drivers, the car's 8th-order band-pass shared across subs).

## 1.57.0 (2026-12-02)

- **Export to WinISD** on the box page's Response tab: the design as a WinISD project (`.wpr`) and its driver as a driver file (`.wdr`). The formats were read from files WinISD saved (a test compares the app's output with them, kept in `packages/app/test/fixtures/winisd/`), not written from memory. Sealed, ported (round or rectangular port), 4th and 6th order band-pass and passive-radiator boxes; "Drivers sharing the box" sets WinISD's driver count, an isobaric design is written as the single driver with WinISD's isobaric switch on. Horn, transmission line, TQWT and 8th-order band-pass are refused with a reason.
- Port lengths are written with WinISD's own speed of sound (343.68 m/s) and end correction so WinISD reads back the designed tuning; a box with no loss is written as QL 100, WinISD's own default.
- Hornresp export is not in this release: one real export was read, which covers only a front-loaded horn; it waits for samples of the other cases.
- No physics change, no spec change, no project-file change. 27 new mutations, all caught.

## 1.56.0 (2026-12-01)

- **As built** tab on the box page: open a measured impedance of the finished box (ZMA from REW, DATS or Driver Probe) and it is overlaid on the design's predicted impedance and on a fitted model. The fit holds the driver at its database values and finds, from 10 to 400 Hz: for a **sealed** box the volume and a leakage QL; **ported** the volume, tuning Fb and QL; **passive radiator** the radiator's resonance (so the box tuning) and QL. A file with no phase column is fitted on size only.
- Readout of designed against as built with 95 % bands and plain advice ("Tuned 4.0 Hz low: shorten the port 2.2 cm", worked from the port as built in the volume it really has; mass to add or take off a radiator; a leak flag when QL is under 5). **Use as-built values** puts the fit into the design, with an Undo. A file that is not this box (a fit more than 30 % off, or on the edge of the allowed volume and tuning) is refused, not shown.
- The sealed box gets a leakage model (a leak across the box compliance, QL) in an optional design field `sealedQL`; absent is the lossless box every sealed design has been, so saved designs read as before. It does not apply while poly fill is on.
- The Driver Probe's Levenberg-Marquardt fitter is now a shared `physics/src/lm.ts`; its tests, including the firmware parity, pass unchanged. The measured file is kept per band while the app is open, not in the project file.
- Shared physics spec v0.35 (box fit), 1 new vector (a sealed box with leakage), 425 in all. 21 new mutations, all caught.

## 1.55.0 (2026-12-01)

- **Listen page** (sidebar, Tools): open your own audio file and play it through up to three designs (A, B, C) and the bare file (Flat), switching while it plays with a 20 ms crossfade. Choices: the PA system sum (on axis at the listening distance, with placement and measured responses), the home speaker, each active PA band at 1 m, saved library boxes, and the Room page's seats (bass only). Each is level matched at 1 kHz (80 Hz for a Room seat). Loop region, volume, a note about headphones. The file stays on the computer.
- Each design's complex response becomes 32768 filter taps at 48 kHz (a radix-2 FFT in `physics/src/fft.ts`) on a convolver. Two changes to the first recipe so the taps read back within 0.1 dB from 30 Hz to 18 kHz: the response is faded to zero from 20 kHz to Nyquist instead of held flat, and delayed 128 samples (the bare file is delayed to match).
- Shared physics spec v0.34 (impulse response), 2 new vectors (FFT against a direct DFT; an impulse response), 424 in all. 17 new mutations, all caught. The Room page's seat response is now available as a complex function.

## 1.54.0 (2026-12-01)

- **Placement:** each PA band and the home speaker can stand free, on the floor or against a wall, in an edge or in a corner, with a distance to the boundary (0.1 to 5 m). It is the boundary shelf of the plugin's room stage (6 dB per boundary at the bottom, half of it at c/(4 d)), applied to the band's pressure so bands still add as complex sums. A horn band takes it too (a mouth on the floor or in a corner). Old files open as free field, number for number; free field stores nothing on a speaker.
- **Room page** (sidebar, Tools): a rectangular room (size, RT60), up to 4 subs (a project band or a saved library box, with position, gain, delay, polarity) and 3 seats; the bass response at each seat from the room modes, 20 to 250 Hz, a plan view and a flatness figure. **Find positions** ranks sub layouts over a 5 x 5 floor plan by seat-to-seat flatness (20 to 120 Hz) with a beam search (deterministic), top 5 with "Use this"; a tick lets it also choose delays. The room is kept while the app is open and is not part of the project file.
- Shared physics spec v0.33 (room modes: axial, tangential and oblique modes up to 400 Hz, damping 6.9/T60), 4 new vectors, 422 in all. 23 new mutations, all caught.

## 1.53.1 (2026-12-01)

- **Calibrated:** a tick on a driver's measured response (Drivers page, under "Measured on the baffle"). Unticked, as before, the measurement is moved to the simulation's level and only its shape counts. Ticked, the level comes from the measurement (dB SPL at 2.83 V and 1 m on axis): above the splice the response is the file, and the simulation below it is moved by the same amount to meet it. The box page's note says which.
- **The file's phase is used:** its time of flight is found (a delay fitted to the file's phase against the splice's own, from twice the splice frequency up to 12 kHz or the file's top) and taken out, and the excess phase that is left is faded in across the splice. A file with no phase, a phase that is not a delay plus something smooth (more than 1 rad rms left), or under an octave to fit over keeps the minimum-phase correction, and the note says so. The box page's note gives the time of flight it found.
- **Off axis from the measurement:** a driver measured on its baffle is, on the Directivity tab and in the VituixCAD export, the measurement times the simulated pattern's change from on axis (limited to 12 dB). The Directivity tab's on-axis curve now equals the main plot's for such a driver.
- **File versions:** a project, a saved design, a library of them or a driver library is written at the newer file version only when it holds measured curves, so an older app refuses exactly those files and opens every other one (1.53.0 wrote every file at the newer version).
- Shared physics spec v0.32 (calibration, the file's phase and off axis), 418 vectors.

## 1.53.0 (2026-12-01)

- **Measured driver files:** a driver in the database can carry a measured response (an FRD file, dB SPL at 2.83 V and 1 m) and impedance (ZMA). On the Drivers page, a driver's form has **Measured data (optional)**: load each file (checked line by line, thinned to 500 points), see its name and range, remove it, and say whether the response was **measured on the baffle** (the default).
- **Splice:** a box, a home speaker slot or a PA band that uses such a driver joins the response onto the simulated box above a **splice frequency** (300 Hz, 50 to 2000 Hz, a field on the box page and a splice line on the plots). The two are joined across a third of an octave. **The level comes from the simulation and the shape from the measurement**, so an uncalibrated file cannot move a driver's sensitivity. The file's own phase is not used: the change the measurement makes gets the minimum phase. Untick **Measured response** to see the simulation alone.
- **A response measured on the baffle** takes none of the model's diffraction above the splice (home speaker slots and free-standing PA bands). The Crossover page's "Start from..." takes the spliced response (200 points with phase) and the impedance file.
- Directivity, the polar maps and the VituixCAD export stay simulated (the Directivity tab says so); the displacement and impedance plots stay simulated; a horn or an isobaric pair keeps its simulated response.
- Project files are version 9, driver libraries and saved-design files version 2, so an older app refuses a file with curves instead of dropping them on a re-save. Shared physics spec v0.31 (measured splice and minimum phase), 414 vectors.

## 1.52.0 (2026-12-01)

- **Voice-coil inductance in the response:** a switch on every design (under Poly fill on the box page, each driver slot of a home speaker and the car page). The coil's inductance now rolls the top of every box off, in the response, the cone displacement and the impedance, as it does in a real driver. A driver with no inductance in its data takes the generic estimate and the switch says so; a coaxial car front keeps none, since its own tweeter carries its top.
- **Port as a tube:** the same place, for ported boxes. The port becomes a duct with the resonances of a real tube instead of one mass of air, with the same tuning and end corrections: in the bass it agrees with the lumped box to a fraction of a decibel (and with the box's leak, QL), and near a long port's own resonance the response shows the dip or bump.
- **Port resonance, always:** a "Port resonance (the tube)" readout and a "pipe" line on the plots, and a warning when it falls inside what the box plays: below 250 Hz on the box page, below the band's crossover on the System page, with what shortens the tube.
- **No saved number changes:** both switches are on for a new design (a starting point, the Brief, a wizard) and off in a design saved before 1.52. Three starting points are retuned so their bands still add at every crossover with the inductance in: roots dub, dancehall and micro stack have a band inverted or un-inverted, and the mini desktop stack's sub is 24 L (was 10) so its port tube rings above its crossover.
- Shared physics spec v0.29 (voice-coil inductance: the exact factor `Z0 / (Z0 + s Le)`) and v0.30 (port modes), 411 vectors.

## 1.51.0 (2026-12-01)

- **Directivity (home speaker):** a new Directivity tab. Each driver is a rigid piston the size of its cone at its place on the baffle, with the baffle's edge diffraction; the drivers add up with their crossover legs, trims, polarity and offsets, so their spacing lobes off axis. Horizontal and vertical **polar maps** (point at a cell to read it), a **spin** chart (on axis, listening window, early reflections, sound power and the predicted in-room response, as in the CTA-2034 method) and the **directivity indexes**. A crossover table gives each driver's own index at each crossover and warns when the two differ by more than 2 dB, with what to change. Works with Baffle set to Diffraction, or Off for a speaker in a wall.
- **Export for VituixCAD:** a .zip with every driver alone in its box at every 10 degrees of both planes (`<name>_hor_deg+30.frd`), each group's impedance (`.zma`) and a readme with each driver's X, Y and Z for VituixCAD's Drivers tab.
- **PA bands:** a **Baffle in the system** setting on the box page's Layout tab. On the ground or stacked (half space) is the default and how every PA box was taken before; Free-standing (diffraction, or the simple step) puts the box's baffle into the system's sum, for a top on a pole. Horns, lines, wedges and boxes facing down stay in half space.
- Sound power and the in-room curve are estimates: the 70 directions are weighted by the part of the sphere each stands for, worked out from the geometry (the standard's own table was not available to check against). Shared physics spec v0.28 (402 vectors).
- The desktop app may now write a binary file (the .zip), still only the file you pick in the Save dialog. No change to project files or to any saved design's numbers.

## 1.50.0 (2026-12-01)

- **Baffle diffraction (home speaker):** the Baffle setting has three choices. **Diffraction**, the default for new speakers, works out how each driver's sound bends round the baffle's edges from where the cut list puts it (drivers moved in the 3D view included): the same 6 dB baffle step in the bass, and above it the ripple a real baffle gives, so a tweeter's place on the baffle now shows in the response. A tower's baffle narrows towards the top and is modelled that way. **Edge round-over** (0 to 50 mm) weakens the ripple; it is an approximation. **Simple step** is the width-only shelf of earlier versions, and **Off** is for an in-wall speaker.
- Projects made before 1.50 open with Simple step, so their numbers do not change. A driver moved off the front baffle, or a baffle facing the floor, takes the simple step, and the notes say so.
- The model is a thin baffle with point-size drivers, on axis only: the cabinet's depth is left out and a big cone's dips come out deeper than real. Shared physics spec v0.27 (393 vectors).

## 1.49.1 (2026-12-01)

- **Web app keeps your work:** the browser version now always runs at `http://127.0.0.1:47474/`, so projects, the library, the driver database, the price list and settings saved in the browser are there the next time. Before, each start used a new address and the browser treated it as a new site with nothing saved. Starting the app again while the last copy is still closing opens the page on that copy.
- **Security:** the web app answers only requests addressed to itself (a website cannot reach it through a renamed address) and sends the same content security policy as the desktop window. The desktop window may only contact Ollama's own port, 11434, on this computer; the Brief's address must use that port.
- Test tools updated (vitest 5); no known vulnerabilities in the app's or the tools' packages. No change to designs, results or project files.

## 1.49.0 (2026-12-01)

- **Resize box:** a new button above the 3D view. On, a click on a wall picks it, with one arrow to move it in or out and a field for the outside size that way. The box keeps its air: the width, height or depth you have not locked change together to make up for it, and **Lock** keeps any of them where they are (with two locked, the app asks to unlock one). **Put back** undoes the resizes.
- The shape is written back as the box's proportions (the home speaker's baffle width and height), so it holds when anything else changes. A port sized for air speed can change with the shape; the app re-solves until the dragged and locked sizes land where they were put. Every shape with proportions takes it: rectangular, trapezoid, tower and the car wedge (its slope kept); horns, folded horns, TQWTs and lines keep the size their design gives.
- No change to project files (the new shape is the proportions already saved).

## 1.48.0 (2026-12-01)

- **A board per panel:** a rectangular box (PA band, home speaker, car box) or a car wedge can cut each of the front baffle, back, top, bottom, sides, and the braces, dividers and shelves from its own stock (A board per panel, under Double baffle). The inside and the air are unchanged; the outside adds each wall's own board, each panel is cut to meet its neighbours, and the 3D view draws every wall at its thickness. On the home speaker page the baffle you type stays the outside.
- **Sheets per board:** every board gets its own sheet layout (thickest first, each sheet captioned with its board), the cut list names the board on every line when there is more than one, and the bill of materials has one sheet line per board. A double baffle's outer layer of other stock is now nested and bought by the sheet, where before it was bought by area and left off the layout.
- The flat-stock and thin-wall warnings follow the thinnest wall (an outer baffle alone does not count). Tapered boxes, horns, folded horns, TQWTs and transmission lines keep one board.
- Project files are version 8.

## 1.47.0 (2026-11-30)

- **Ports on any wall:** every port has a wall list above the 3D view, next to the drivers' (front, back, top, bottom, left, right). A port put on another wall leaves its place and is centred there; click it in the 3D view to drag it across its own wall or type its place, and **Reset ports** puts them back. A slot built against a wall slides along it and stays on that wall; a horn's mouth stays put.
- **Drag on every wall:** a port can now be dragged on a sloping wedge baffle and on a baffle facing down, where before it could only be typed.
- **Checks:** a port longer than the box is deep behind its wall is warned, the too-close warnings measure from the edges of the wall it is on and from the drivers there, and the clearance check covers a port on any wall.
- The hole is cut in that wall in the 3D view with its tube running into the box, the Build page draws the wall (with an SVG; the caption names ports as ports), and the cut list notes the hole on that panel. The port's type (round, rectangular, slot) stays on the box page's Layout tab. The response is unchanged.
- Project files are version 7 (an older app refuses the file rather than putting the ports back).

## 1.46.0 (2026-11-30)

- **Drivers on any wall:** every driver and passive radiator has a wall list above the 3D view (front, back, top, bottom, left, right). A driver put on another wall leaves the baffle and is centred there; click it in the 3D view to drag it across its own wall (any way the wall faces, sloping wedge baffles and leaning tower sides included) or type its place, and **Reset drivers** puts them back. It stops a wall thickness in from the edge, and a driver too big for its wall is warned. Every shape takes it; a folded or straight horn, a TQWT and an isobaric pair keep their drivers, with a warning.
- The hole is cut in that wall in the 3D view, the Build page draws the wall (with an SVG), the cut list notes the hole on that panel, and the clearance check covers the new place. The response is unchanged (the simulation has no term for the wall).
- Project files are version 6 (placements are saved; an older app refuses the file rather than putting the drivers back on the front).

## 1.45.0 (2026-11-30)

- **Thin flat stock for desktop speakers:** the Wall material list adds 1/16, 1/8 and 1/4 in flat stock (3 and 6 mm in metric), and a typed wall or outer baffle can now be as thin as 1.5 mm (was 3 mm, which turned 1/16 in into 3 mm). Below 4 mm the Build page says to glue the joints only, with no screws, and to brace every panel, and the bill of materials drops the wall screws.
- **Price list:** with sheets of close thicknesses on one price list (3 mm and 1/8 in), each line now takes the nearest one instead of the first listed.
- No change to designs, results or project files.

## 1.44.0 (2026-11-27)

- **Brand kit look:** the Sound System Designer logo replaces the "SSD" badge at the top of the sidebar (the mark alone when the sidebar is narrow); the app, installer, taskbar and shortcut icons are the brand's speaker-and-curve icon; the browser tab has the same icon; the About page leads with the wordmark, LOUDSPEAKER SYSTEM DESIGN, the version and what the app does, then the licence and what the numbers are.
- No change to designs, results or project files.

## 1.43.0 (2026-11-27)

- **Brand kit logo:** until you save a price list, its logo is the Sound System Designer wordmark (made for white paper), so a first estimate or invoice already has a logo at the top. A new **Use the app logo** button on the Price list page puts it back at any time. A price list you already saved keeps its logo or no logo, and Remove logo stays removed.

## 1.42.1 (2026-11-27)

- **Price list logo:** a logo over 500 KB, or a file the system gave no image type, was turned away with a one-line message that was easy to miss, so the logo seemed to load and then was gone. Now any image the app can open is used: it is scaled down to fit 600 x 240 pixels (it prints at most 240 x 80) and kept as a PNG, and a message says which file was used. A file that is not an image says so and keeps the logo you had.

## 1.42.0 (2026-11-27)

- **User Guide 1.42.0** for the new look (last of the UI redesign, 1.39 to 1.42): chapter 3 rewritten around the sidebar, top bar, tabs, the 3D view and the readings strip; the tabs of the System, box, Build and Crossover pages described in their chapters; every screenshot retaken in the new layout.
- Fixes: a plot in a narrow cell (the Response tabs' plot grids) now fills its cell instead of sitting small in the middle; every slider and tick box, the 3D view's Explode slider included, takes the selection white instead of the browser's blue.
- No change to designs, results or project files.

## 1.41.0 (2026-11-26)

- **Every page fits the window** (third of the UI redesign). Tabs run across the full width of each page.
- System: Bands and crossover, Levels and limits, Trims and amps; the system plot fills the free space; a strip with crossover points, loudest average level and which band stops first.
- Crossover: Design, Drivers, Response, Circuit, Parts, Compare; the whole schematic fits its panel; the strip shows the lowest load on the amp.
- Build: Cut list, Baffles, Sheets, Bill of materials, with Walls and sheets beside each; a strip with panels, sheets, waste and warnings.
- Drivers: filters and the driver form beside the list, which scrolls on its own with a fixed header. Price list groups and the Estimate / Invoice editor and page each scroll in their own panel.
- Printing a tabbed page prints every tab's sections. No change to designs, results or project files.

## 1.40.0 (2026-11-26)

- **Box, home speaker and car pages fit the window** (second of the UI redesign): tabs on the left with their settings, the 3D view always in view top right, the open tab's plots under it filling the space, a strip of readings along the bottom. The tab you were on is remembered.
- Box tabs: Driver, Enclosure, Layout, Response (all five plots), Compare. Home speaker: Cabinet, Shape and build, Drivers, Readouts. Car: Install, Subwoofer, Enclosure, Level and power.
- Readings strip: the page's key numbers, load and alternator margin green or scarlet, and a Warnings tile that opens the tab listing them.
- Brief and Save or load fold down from the top bar; a running brief keeps running while folded.
- Wizard steps that show a design page fit the window the same way, 3D on every step.
- Selected buttons are outlined, not filled. A tab longer than the window scrolls inside its own panel. No change to designs, results or project files.

## 1.39.0 (2026-11-26)

- **New look and frame** (first of the UI redesign, 1.39 to 1.42): a sidebar replaces the header buttons. Design (PA system, Home speaker, Car subwoofer, Crossover; the design you are on lists its own pages: System, each band's box, Build), Wizards, Tools (Library, Drivers, Driver Probe, Price list, Estimate / Invoice), About with the version at the bottom. Under 900 px wide it shrinks to icons.
- A top bar holds the page name, the Metric / Imperial switch and Save / Open project. The window is fixed: only the page area scrolls.
- Colours: black and cool steel; soft white marks what is selected, steel cyan draws plot curves and drawing holes, green only for pass, scarlet only for faults.
- The Build page no longer has a 3D preview (it is on the box, home speaker and car pages). Clash warnings stay.
- Sidebar icons from `lucide-react` 0.460.0. No change to designs, results or project files.

## 1.38.0 (2026-11-26)

- **System wizard** (header button): builds a PA system in order on a copy of the design. What (the PA system as it is, a starting point, or a fresh default), Bands and crossover (number of bands, points, alignment; apply a saved crossover or build one with the Crossover wizard), Boxes (per band: keep it, use a saved PA box, or build one with the Box wizard locked to that band), Drivers and amps, Level (Level the bands, trims, delay, invert, solo, mute), Check.
- The Box and Crossover wizards open inside it on its copy; what they finish with comes back into the system, never the design (a crossover is applied to the system's points when the ways match).
- Finish: Save to library, Use as the PA system (bands, boxes, amps and crossover; project name, shop, invoice, home speaker, car and Crossover page kept; undoable), or Save and use.
- Outside the wizard the System page is unchanged. This completes the library and wizards plan (1.35 to 1.38).

## 1.37.0 (2026-11-26)

- **Crossover wizard** (header button): builds a crossover one step at a time on a copy of the design. What (from the Crossover page as it is, or a fresh default), Ways (active or passive, 2 to 4 ways, sub split, or start from the PA system, home speaker or car fronts), Drivers, Crossover points, Alignment (with Compare crossovers), Circuit (active circuit and values; passive Zobel, amplifier and Optimise the parts), Check (schematic, parts, bill of materials, polarity and timing, warnings).
- Finish: Save to library, Put on the Crossover page, Save and use, or Apply to the PA system, home speaker or car fronts (when the ways match); every load is undoable.
- Outside the wizard the Crossover page is unchanged.

## 1.36.0 (2026-11-26)

- **Box wizard** (header button): builds a PA box, a home speaker or a car sub one step at a time. What (which kind; for a PA box which band of the current system; start from what is on that page or a fresh default), then for a PA box Driver, Box type (with Compare box types), Size and tuning (the Cookbook open), Shape and build (with the 3D view), Check; for a home speaker Cabinet, Drivers, Check; for a car sub Install, Subwoofer, Enclosure, Check. Each step shows only its part of the usual page; Back keeps your entries, done steps can be clicked.
- The wizard works on a copy: nothing in the design changes until **Use in the design** (undoable). **Save to library** keeps it as a saved design; **Save and use** does both. Finish needs a name.
- Outside the wizard the box, home speaker and car pages are unchanged.

## 1.35.0 (2026-11-26)

- **Library of saved designs** (header button): keep a PA box (the band's box and cabinet build), a home speaker, a car sub, a PA system (bands, boxes, amps, crossover points) or a crossover on its own and use it again in any project. Search, filter by kind, rename, notes, delete (asks first), save one as a file, export and import the whole library. Kept on this computer, shared by every project.
- **A save/load bar on every design page:** save the design shown, load a saved one of that kind, open a saved file. The System page also puts a saved PA box into any band and applies a saved crossover (the ways must match the bands). Every load can be undone.
- Using a saved design copies it in: later changes in the library do not touch projects that used it.
- Files: `.ssd-box.json`, `.ssd-speaker.json`, `.ssd-car.json`, `.ssd-system.json`, `.ssd-xo.json`, and `.ssd-library.json` for a whole library; read back through the same sanitiser as project files. Project file unchanged (version 5).

## 1.22.0 (2026-11-25)

- **The Brief learns everything since 1.4**, every new setting optional (a brief that does not ask is answered as before): port shape (round, rectangular, slot along a wall) and air-speed sizing, box losses, fibre fill, driver layout (columns, magnet out, push-pull, firing down), passive-radiator area, compliance and mass, transmission line and TQWT kind, stuffing and length, horn folds (legs, depth, style), build options (bracing, trapezoid or tower shape and taper, double baffle) per PA band, per speaker and for a car box, and the crossover alignment and order. The prompts say which words mean which setting.
- **Your database drivers in the Brief:** the model may name them (favourites first, at most 40, filtered by kind for each page: speaker woofer and tweeter groups, car sub and fronts).
- **A Brief on the Crossover page:** active or passive, alignment, order, topology, E-series and points for the page's own drivers; impossible combinations refused; compare and load with Undo.
- Build page fix (found checking 1.22): a horn, transmission line or TQWT band no longer shows Width / Height / Depth and the Cookbook proportion buttons, which did nothing for them (their box follows the flare or the line); a note says so. The Cookbook proportion button matching the box's current proportions now shows as selected (new boxes start at Thiele 2.6 : 1.6 : 1, so clicking that one changes nothing).
- The Brief no longer accepts a "custom" driver (its schema never offered one): the validator now agrees with the schema.
- Real-model check on llama3.1:8b: before 1.22 the 24 fixed briefs gave 63 of 72 answers first try; see the iteration log for the 1.22 run and the 12 new briefs.

## 1.21.0 (2026-11-25)

- **Price list** (header button): one list for every project, kept on this computer, exported and imported as a `.ssd-prices.json` file. Currency symbol and default sales tax; your business name, address, contact and a logo (image up to 500 KB); sheet goods per sheet by thickness and size (thinner stock bought by area priced per m2 from the sheet of its thickness); port tube per m, terminal cups, speaker wire per m, screws per 100, glue, damping, stuffing, gasket, wall damping sheet, car cable per m, fuse and holder, and crossover capacitors, inductors, resistors, op-amps and the board. The app ships no prices. A database driver is priced from its own Price on the Drivers page.
- **Estimate / Invoice** (header button), saved with the project: lines from the Build page's bill of materials priced from the list, each editable (description, quantity, unit price, taxable, shown); custom lines and labour (hours x rate); the Crossover page's parts on request (a Crossover project invoices only those); subtotal, sales tax on taxable lines rounded once, fees after tax, total, all in whole cents. Estimate or Invoice, number, date, due date (30 days on by default), Bill to, notes and terms. Print or save as PDF prints the invoice alone with the logo and both blocks; Download CSV.
- The bill of materials gains **Speaker wire (inside the cabinets)**: one twin run per driver, the box height plus its depth.
- Project file version 5 (adds the invoice); version 4 and older files open with an empty estimate.

## 1.20.0 (2026-11-25)

- **Port air speed:** every ported box shows the peak air speed in its port at the design power (shared spec v0.25, 381 vectors: the port's volume velocity in the vented box, the peak voltage sqrt(2 P Re) lowered so the cone stays within Xmax, from fb/sqrt(2) to 4 fb). The design power is what the band's amplifier puts across each driver; a home speaker uses the driver's rated power, a car sub the amplifier's power shared over the subs. 17 m/s or less is clean, up to 30 m/s a note (some chuffing), above 30 m/s a warning.
- **Size the port for air speed** (on for new designs and every starting point; off for designs saved before 1.20): the port is sized for 17 m/s. On the Build page, where its tube does not fit the box (it must end a port's width short of the back wall), it is narrowed a step at a time up to 30 m/s; a PA band or car box that still does not fit is made deeper 10 % at a time with the air held, as long as the driver hole still fits the smaller face. Typing a size turns it off. With it on, the Cookbook's minimum-vent rule of thumb (the cone's full Xmax at the tuning) is a note, not a warning. The Build page notes every port's size, length and air speed.
- **Slot ports:** a third port shape, **Slot along a wall**: horizontal it lies on the bottom wall, vertical against a side wall; the wall is its fourth side, so it is cut as a cover over two ends and displaces its outer box less that side.
- **Double baffle** (PA bands, home speakers, car boxes): a second front baffle glued over the first, with holes the drivers' frames sit in (outside diameter plus 2 mm) so they look flush. Its thickness is the walls' or any other (then listed as its own stock, not on the sheet layout, bought by area). Cut list, a drawing and SVG of the outer baffle, glue and screws in the bill of materials, the outer plate in 3D. A port runs through both baffles (the outer layer is outside the box, so less tube is taken out of the air). The flange is checked against the outer layer: it sits below the face, flush, or stands proud. Horns take one too (the mouth, and a folded scoop's driver, where the inner baffle has them); wedges, columns and baffles facing down keep a single baffle, with a warning.
- **Horns always inside their cabinet:** a horn whose flare is longer than 0.8 m, and every scoop, is built folded with the recommended fold (a fold set by hand is kept; the box page still simulates the horn as set). A shorter front-loaded horn is built straight in a **Horn box**: as wide and high as its mouth or the driver's frame, whichever is bigger, the flare from the mouth (centred on the front) back to the throat, the throat chamber as a gap the full inside size, a driver board, and a sealed can behind it as deep as its air needs and at least as deep as the driver reaches (a warning says when that holds more air than designed). Cut list, drawings and 3D (the flare drawn inside the box) follow.
- **Driver frames:** holes on a baffle are spaced frame to frame (20 mm between frames), not cut-out to cut-out, and a frame over a port, another frame or the baffle's edge is a clash, with a warning.
- **Starting points** (all still build clean): the mini desktop stack's sub 6 -> 10 L, the 3-way floorstander's woofer 40 -> 44 L, the sedan's 12 in ported box narrower and deeper, the SUV's two 10 in box wider, the truck's two 10 in box 60 -> 55 L and a little lower: room for a port at a clean air speed. The desktop 2-way, ported bookshelf and D'Appolito baffles 3, 3 and 2 cm taller for the frame spacing. The dancehall stack's and selector's rig's scoops 54 cm wide and the mini scoop set's 18 cm, so the chamber across the top of the fold fits the driver; the horn starting points no longer carry their own box proportions (a horn's box follows its flare).
- Project file unchanged (version 4); new optional fields on a design (`portAuto`, `portOnWall`) and on a box's build or a speaker (`doubleBaffle`, `outerMm`).

## 1.19.0 (2026-11-25)

- **Every number on a driver datasheet:** the driver form (four boxes: Thiele-Small parameters, power and impedance, mounting and size, response weight and price) adds part number, power MAX (Pe is now labelled RMS), voice coils and ohms per coil (a 4+4 ohm dual coil; nominal impedance worked out as the coils in series when not typed), voice coil diameter, nominal diameter, overall outside diameter, bolt circle, mounting holes, flange thickness, frequency response range, weight and price. Lengths take millimetres, centimetres or inches as a datasheet writes them (5-1/2", 4.125 in), Vas takes litres or cubic feet, weight kg or lb. Contradictions are refused (MAX below RMS, cut-out not smaller than the frame, a response high end below its low end, half a voice coil). The CSV template and import have the new columns; part number is its own column now (it used to fill the model). Search finds part numbers.
- **The driver as built:** a database driver's own cut-out sets the baffle hole, and its name (not "Custom driver") is used in the cut list and bill of materials. A generic driver gets an estimated real-size cut-out: 1.12 times its cone, a dome or planar tweeter its faceplate (dome + 4 cm), a car front class its own hole (earlier versions cut every hole the size of the cone).
- **True-size drivers in 3D:** the frame, cut-out, basket, cone and motor are drawn to the database numbers (silver frame) or to an estimate from the cone (grey frame; the car sub classes use their known mounting depth).
- **Clearance check:** a driver whose basket or motor (plus 5 mm behind the motor) reaches a wall, brace, divider, port tube or another driver is drawn red with what it hits, and the Build page warns how much room is missing and what to change; an estimated driver says so and asks for its numbers. PA bands, home speakers and car subs; rectangular, tapered and wedge boxes.
- **Speaker chamber shelves:** a driver crossed by a chamber shelf moves down below it, so each sits wholly in its own chamber (the 2.5-way tower's lower woofer did not).
- **Folded horns:** the driver's chamber is at least as deep (or, for a driver hanging from the shelf, as high) as the driver reaches, plus 5 mm; it was a fixed 10 cm.
- **Starting points:** every system, home speaker, car and box-page horn starting point builds with no warning and no clash, checked by a test. Changed to get there: the Jamaican stacks' horn chambers (bigger, squarer), the box page's Bass horn, Scoop (50 L chamber, 54 cm wide, 112 cm deep), Mid, HF and Mini mid horns, the Desktop 2-way (23 cm tall) and the Studio monitor (28 cm wide).
- Project file unchanged (version 4); a stored database driver keeps the extra numbers when the entry has them.

## 1.18.0 (2026-11-23)

- **Outline nesting for the car wedge and the horn:** the two sides of a car wedge box are right trapezoids; they are now drawn with their true outline on the sheet layout (SVG, DXF, on screen) and laid as a pair, one turned half a turn, their slanted edges a kerf apart, which makes a rectangle with no waste but the kerf. A horn section whose ends differ in height has two isosceles trapezoid sides, which pair head to tail the same way as a tower's front and back. The cut list notes give the two parallel edges; a section with equal ends is a rectangle and says so. The waste figure counts true areas.
- The angled sides of a trapezoid or tower box were already rectangles (the slant length by the height or depth), so there was nothing to nest; that note in 1.16.0 was wrong.
- A wedge side's drawing (Baffles section) is to the size of its outline. Project file unchanged.

## 1.17.0 (2026-11-23)

- **Home speaker shapes take chamber partitions and any port position:** a trapezoid or tapered tower speaker no longer falls back to a rectangle when it has chamber partitions (a 3-way with separate chambers, a woofer and midrange in their own air) or the port is on the back wall or beside a driver. Each partition lies flat where the air above it has run out: a trapezoid's is a trapezoid, a tower's is a rectangle as wide as the interior at that height, so a tower puts the shelf lower than a plain share of the height would (the air above a level is a quadratic in it). The partitions' wood is taken out of the air and the depth grows to hold it; the cut list lists them with the bevel of the sloping side walls, and the 3D view shows them.
- A rear port is drawn on the back wall: the narrow end of a trapezoid, the trapezoid back of a tower, in the baffle drawing, the SVG download and the 3D view (seen from behind, as for a rectangular box). A tower warns when a rear hole reaches the leaning wall at the narrow top.
- Still built rectangular, with a warning: several columns of drivers, and a baffle facing down.
- Project file unchanged.

## 1.16.0 (2026-11-23)

- **Outline nesting:** on the sheet layout a trapezoid panel (the front and back of a tower, the top and bottom of a trapezoid box, a tower's brace frames) is drawn with its true outline in the on-screen layout, the SVG and the DXF. Two identical trapezoids are laid head to tail, a saw kerf apart along their slanted edges, as one unit, so a pair takes (wide - narrow) / 2 less sheet length than two bounding rectangles; a pair wider than a sheet is split. The waste figure now counts the true area of each piece. Rectangles, the angled sides, the wedge and horn sides pack as before.
- Project file unchanged.

## 1.15.0 (2026-11-23)

- **Home speaker shapes:** the Build section of the home speaker page has a **Shape** (Rectangular, Trapezoid, Tapered tower) and **Narrow end over wide end**. The baffle is the wide end, so it keeps the width and height set above and the depth follows from the air (drivers, ports and braces taken out). The cut list, drawings, lining, 3D view and bracing are the PA page's. It needs one chamber (no partitions), one column of drivers, a baffle facing front and the ports under the drivers; anything else is built rectangular with a warning saying why. A tower warns when a hole reaches the leaning wall at its narrow top. Speaker templates keep the chosen shape.
- Project file version stays 4; old files open as rectangular (a new optional shape and taper on the speaker).
- Test: the slow vented-box solver test has a 30 s limit (it timed out under load).

## 1.14.1 (2026-11-23)

- **Tapered boxes get bracing:** the Bracing setting now works on a trapezoid and a tapered tower. Each brace is a frame across the interior (a window of bars cut out) evenly spaced from front to back; the cut list has a frame per brace of a trapezoid, or a trapezoid frame repeated for a tower; the wood is taken out of the air so the net volume still holds. The 3D preview shows them (when see-through or exploded) with their windows.
- **Fix: a tower's baffle in 3D** now has the driver and port cut-outs through it, as the rectangular and trapezoid boxes do.
- **Fix: the Shape control on the Build page** is stacked (label above the box) like the other long lists, so its text no longer runs past the edge of the band's card and pushes the card's labels out of view.
- **Fix: the exploded 3D view** now moves every wall of a tapered box, a car wedge and a TQWT column away from the centre of the cabinet. The angled walls were drawn as prisms that did not take part in the explode, so only the flat walls moved.

## 1.14.0 (2026-11-23)

- **Tapered boxes:** a PA band's box on the Build page can be a **trapezoid** (the side walls angle in over the depth: wide front, narrow back) or a **tapered tower** (they lean in over the height: wide bottom, narrow top), with a taper from 0.3 to 1 (narrow end over wide end). The air of the design is held exactly. The cut list has the panels of the shape: trapezoid top and bottom (or front and back), angled or leaning sides cut to their slant length with the bevel angle in the note, and the parallel edges of every trapezoid. A tower's baffle is drawn as a trapezoid; every trapezoid panel is drawn to scale with the length of its edges and can be downloaded as SVG. The 3D preview shows the walls, holes and drivers.
- Sealed, ported and passive-radiator boxes with one driver facing front; anything else (a band-pass box, a horn, several drivers, push-pull, columns, a baffle facing down) is built rectangular with a warning saying why. A hole that reaches the leaning wall at the narrow top of a tower is warned about.
- The sheet layout lists an angled panel by its bounding rectangle, as the wedge and horn sides are. Home speaker and car pages are unchanged.
- Project file version stays 4; old files open as rectangular boxes (a new optional shape and taper per band).

## 1.13.0 (2026-11-23)

- **Compare crossovers:** on the Crossover page, the same drivers and crossover points through up to four variants of network (active or passive), alignment (Butterworth, Linkwitz-Riley, Bessel, Chebyshev) and order (1 to 8, each 6 dB per octave; passive up to 4), drawn over the current one: summed level, phase and group delay, and the amplifier's impedance when the page is passive. Presets: orders 1 to 4, every alignment at this order, active against passive. A combination that cannot be built is refused with the reason.
- **The table:** sum flatness (dB rms over the crossover region), how far the filters alone sum from 0 dB within an octave of a crossover, whether the upper driver must be reversed, peak group delay, filter stages (active) or parts (passive), passband loss, the lowest amplifier load, the hottest part, warnings. A passive variant that cannot be built shows its reason. **Use this** makes a variant the crossover on the page.
- Project file version stays 4; nothing new is stored.

## 1.12.0 (2026-11-23)

- **Compare box types:** on the box page (not for a horn), the same driver in sealed, ported, passive-radiator, band-pass, 6th- and 8th-order band-pass, transmission-line and TQWT boxes drawn over this one: response, cone excursion with the Xmax line, impedance and group delay, and a table (air, tuning, the -3 dB edges, ripple, peak cone excursion and its share of Xmax, peak group delay, warnings). **Cookbook alignment** sizes each box for the driver (sealed for Qtc 0.707, ported on QB3 at QL 7, the passive-radiator and band-pass designs); **Same air** only changes the type. **Use this** makes a candidate the design.
- **Find drivers for this box:** every usable driver in the database and the generic classes, put in this box (box, tuning, port and chosen power kept) and ranked 0 to 100: 40 % reaching the wanted -3 dB point (full marks at or below it, none at twice it), 30 % a flat passband (full to 1 dB of ripple, none at 6 dB), 30 % staying inside Xmax (none at twice Xmax), 10 off per warning (at most 30). Filter by kind and favourites, Show draws a driver over the current response, **Use** puts it in the box.
- The alignment solvers are slow (up to a second each), so their answers are kept while you change the box.
- Project file version stays 4; no new stored fields.

## 1.11.1 (2026-11-23)

- **Car front speakers on the database:** the woofer, coaxial and tweeter pickers on the car page list your favourites and your database drivers (by kind: woofer, midrange or full-range; coaxial; tweeter) beside the generic classes. A database driver uses its own **cut-out** (width or diameter, and height for an oval) and **mounting depth**, new optional fields on a driver (form, CSV columns `cutout_mm`, `cutout_h_mm`, `depth_mm`); without them both are guessed from the cone and a warning says so. The opening follows the cut-out, and the adapter ring, bill of materials, response checks and the crossover import carry the driver. Choosing a generic class drops a database driver.
- Project file version stays 4.

## 1.11.0 (2026-11-23)

- **Driver database:** a Drivers page with your own drivers (manufacturer, series, model, kind, notes and every Thiele-Small number including Le, Mms, Cms, Bl, Rms, sensitivity, Znom and Xmech), search, filters (favourites, ready to use, kind, maker, source, fs, Qts, Vas, cone diameter) and sorting. Favourites are green; generic drivers can be starred too. Missing numbers (third Q, Vas and Cms, Mms, Bl, Rms) are worked out and marked; out-of-range or inconsistent input is refused.
- **Import and export:** CSV with identity and extended columns, Driver Probe files, whole libraries. The old measured-driver library is converted once; the old data is left in place.
- **One driver picker** on the box, home speaker and car pages: favourites, your drivers, generic classes, Custom. A design keeps a copy of the driver, so a project opens without the library; Update from the library re-copies it after an edit. Use in design works for any PA band, home-speaker slot and the car subwoofer.
- The Driver Probe page saves into the database; its own saved-drivers table and CSV importer are gone.
- Project file version 4 (files from 1.10 and earlier open as before; a 1.11 file is refused by older versions).
- Not yet: the car page's front speakers still choose from the generic classes only.

## 1.10.1 (2026-11-21)

- **Small and mini-system drivers:** nine generic classes (2 in and 2.5 in full-range, 5 in mid, 5 in and 6.5 in sub, 0.5 in dome, 0.75 in, 1.4 in and 2 in compression drivers), appended to the class list so saved projects are unchanged.
- **Mini horns:** Mini bass horn, Mini mid horn and Mini HF horn starting points on the Box page.
- **Desktop Jamaican-style stacks:** three PA starting points (mini desktop stack, mini scoop set, micro stack); a starting point can now set the lowest frequency played.

## 1.10.0 (2026-11-21)

- **Crossover:** a fourth mode beside PA system, Home speaker and Car subwoofer. 2, 3 and 4 ways and a subwoofer split; Butterworth, Linkwitz-Riley, Bessel and Chebyshev, orders 1 to 8 (passive up to 4); polarity advice and time alignment.
- **Active circuits:** Sallen-Key (equal-component and unity-gain), multiple-feedback and state-variable stages, with every part value, E24 or E96 snapping and the error it causes.
- **Passive networks:** ladders designed against the driver's real impedance (voice-coil inductance and a resonance, or an imported ZMA file; an FRD file for the response), Zobel, L-pad, a deterministic optimiser that keeps the amplifier above its minimum load, and the volts, amps, heat and capacitor rating of every part.
- **Outputs:** schematic (SVG, or print to PDF), bill of materials and parts list (CSV).
- **Apply to the design:** the alignment, order and frequencies go back into the PA system, the home speaker and the car fronts, with Undo. Those three pages now take any alignment; Linkwitz-Riley 4, the default, gives the same numbers as before.
- Project file version 3 (older files open as before; a 1.10 file is refused by older versions). Shared spec v0.24 (378 vectors).

## 1.9.1 (2026-11-19)

- **Datasheet import:** bulk-import drivers from a CSV, with derived Q values and consistency checks, and a downloadable template.
- **Home speaker port position:** put the port under the drivers, beside the top or lowest driver (left or right), or on the back wall, with offsets; it moves the hole in the cut list, baffle drawing and 3D view only.
- Documentation: README, CHANGELOG, [box types](docs/box-types.md), User Guide, and all screenshots refreshed.

## 1.9.0 (2026-11-19)

6th-order and 8th-order band-pass, TQWT, level readouts on every box, transmission line cut as a real folded box, the new types on the car and speaker pages and in the Brief. Also in 1.9.0: the **Driver Probe page and driver library** (measure a driver with the Driver Probe rig over USB or WiFi, live impedance curve and Thiele-Small fit, added-mass method, save, export and import `.driver.json`, Use in design; see [docs/driver-probe.md](docs/driver-probe.md)). Shared spec v0.19 (273 vectors).

## 1.8.0 (2026-11-16)

Loudspeaker Design Cookbook alignment: box losses QL, vented alignments, closed-box Qtc design, fibre fill, efficiency and vent checks, passive radiator and transmission-line box types, cabinet and baffle rules.

## 1.7.0 (2026-11-16)

The scoop bin: a tapered folded horn with sloped septa.

## 1.6.0 (2026-11-16)

Folded horns (stacked legs in one box), the recommended fold, push-pull side by side.

## 1.5.0 (2026-11-16)

Driver layouts (columns, rows, magnet in or out, push-pull, facing down), rectangular ports, drivers in 3D, desktop or browser launcher.

## 1.4.0 (2026-11-11)

The Ollama Brief designs a whole home speaker or a car install.

## 1.3.0 (2026-11-11)

Car audio: subs in a shared box or wedge, amplifier and cabin gain, vehicle space, 12 V checks, front speakers, nine starting points.

## 1.2.0 (2026-11-11)

Home speakers: 2-way, MTM, WTW, TMM, 3-way and 2.5-way with baffle step and a one-cabinet cut list.

## 1.1.0 (2026-11-10)

Inch units on the Build page and in exports; stricter Brief schema.

## 1.0.0 (2026-11-10)

Tauri desktop app and installer, native save and open dialogs, project files, Ollama brief-to-design, 3D preview, SVG and DXF export, cut list and bill of materials, whole-system designer, horn designer, direct-radiator box designer.
