<p align="center"><img src="docs/banner.png" alt="Sound System Designer" width="720"></p>

<p align="center"><b>LOUDSPEAKER SYSTEM DESIGN</b></p>

Design Around Your Own Loudspeaker Drivers

Sound System Designer gives you the flexibility to work with the drivers you choose: start from editable general-purpose
driver presets, or enter the Thiele-Small specifications of your actual drivers (Fs, Qts, Vas, Re, Le, Sd, Xmax and the rest),
or measure them with the Driver Probe rig, and use them throughout your enclosure and system designs.

Windows desktop app (also runs in a browser).
Version 1.58.1.

> **Disclaimer:** every number here is a calculated estimate from a simplified model, not a measurement of a real
> loudspeaker. Use it to explore and compare designs, then check anything you build, or rely on for safety, against real
> drivers, a real amplifier and real measurements. It is provided as is, without warranty (see `LICENSE`).

- PA System Design
- Home Loudspeaker Design
- Car Audio Design
- Enclosure & Horn Simulation
- Crossover & Amplifier Configuration
- 3D Cabinet Design & Fabrication

**[Download the Windows installer](https://github.com/spinsycle/sound.system.designer/releases/latest)** (unsigned: if
SmartScreen warns, choose More info, then Run anyway). The [User Guide (PDF)](docs/User-Guide.pdf) covers every page of the app.

**New since 1.44:**

- **Place it where you want it (1.45 to 1.49):** drivers, passive radiators and ports on any wall, dragged in the 3D view; a board
  thickness per panel; thin flat stock down to 1/16 in; resize a box by dragging a face while it keeps its air.
- **Closer to a real box (1.50 to 1.52):** baffle edge diffraction, directivity with polar maps, spin curves and a VituixCAD export,
  voice-coil inductance, and port pipe resonances.
- **Measurements (1.53, 1.56):** put measured FRD and ZMA files on a driver, and fit a finished box's measured impedance for its real
  volume, tuning and leakage, with port advice (the **As built** tab).
- **Room and ears (1.54, 1.55):** floor, wall and corner placement, a **Room** page with room modes and a sub position search, and a
  **Listen** page that plays your own audio file through your designs.
- **WinISD export (1.57):** project and driver files.

- **Boxes and horns:** sealed, ported, passive-radiator, band-pass and horn-loaded boxes (front-loaded horns and rear-loaded scoops;
  exponential, hyperbolic, tractrix and conical flares), transmission lines, and, new in 1.9, the **6th-order band-pass** (a
  vented rear and a vented front chamber), the **8th-order band-pass** (a rear chamber vented to the room, vented into the front
  chamber, or sealed, with a front of two chambers in series) and the **TQWT** (a tapered quarter-wave tower), with response,
  excursion, impedance and group-delay plots. Every box shows its level in the passband, the level at the amp power, the highest
  steady level and the power at that limit. The 6th- and 8th-order boxes have a design helper that finds chambers, tunings and ports
  for a passband you give it. The Cookbook has no equations for these two or for the TQWT: they are derived and checked against
  numeric solves of their circuits, not against a book (the app says so where they appear). A transmission line is cut as a folded
  box with a chamber for the driver, and a TQWT as a tapered column.
- **Systems:** up to four bands behind crossovers (Linkwitz-Riley 4 unless you choose another alignment); trim, delay and polarity per band; drivers and wiring; an
  amplifier per band with load, power and excursion limits and a max-level table; the summed response in dB SPL; eleven
  generic starting points, including three desktop-size Jamaican-style stacks (mini desktop stack, mini scoop set, micro stack) built
  from small drivers and small horns. Driver classes run from a 0.5 in dome and 0.75 in compression driver up to 21 in.
- **Home speakers:** a second mode for one cabinet with several drivers, desktop to floorstanding: 2-way, MTM (D'Appolito),
  WTW, TMM, 3-way and 2.5-way, with dome, planar and woofer classes from 0.75 in to 21 in, a baffle step from the
  baffle width, a crossover between the drivers, and eight starting points. It builds a one-cabinet cut list with the
  drivers placed on the baffle, a shelf between separate woofer chambers and a port per ported driver.
- **Car audio:** a third mode for a car install: one to four subs (single or dual voice coil, series or parallel) in one
  shared box or a wedge, an amplifier (optionally bridged) with its load and limits, the cabin gain of the vehicle, a vehicle
  space with a fit check, the 12 V side (supply current, cable gauge and drop, fuse, alternator), front speakers (a component
  set or a coaxial in a door, kick panel or the dash, with adapter rings), the whole system in one plot, and nine starting points.
  Sealed, ported, passive-radiator, band-pass and 6th- and 8th-order band-pass boxes are available for the sub (a TQWT, a line or a horn
  is too big for a car); a home speaker's woofer slot can also be a passive radiator.
- **Driver layouts and ports:** in any of the three modes, drivers can sit in columns and rows on the baffle, face down (with a
  floor clearance), be push-pull pairs on opposite walls, and have the magnet inside the box or sticking out through the baffle.
  A PA band can put several drivers in one box ("Drivers per box"). Ports are round or rectangular (horizontal or vertical); a
  rectangular port is built from sheet and appears in the cut list. The Build page's 3D view has a **Show speakers** switch that
  draws the drivers installed. Rectangular-port length uses the equivalent diameter for its end correction (approximate for slots);
  push-pull changes the build, not the response (opposed walls, or side by side on the front with one magnet inside and one outside).
- **Nine box types:** sealed, ported, passive radiator, band-pass, 6th-order band-pass, 8th-order band-pass, transmission line, TQWT and
  horn. See [docs/box-types.md](docs/box-types.md) for each one with screenshots and what is and is not checked.
- **Crossovers (new in 1.10):** a fourth mode, **Crossover**, designs the crossover itself for 2, 3 or 4 ways or a subwoofer split.
  Butterworth, Linkwitz-Riley, Bessel and Chebyshev (orders 1 to 8; passive networks up to 4), with polarity advice and time
  alignment. **Active**: parts for every stage of Sallen-Key, multiple-feedback or state-variable circuits, snapped to E24 or
  E96 with the error shown. **Passive**: LC networks designed against the driver's real impedance (voice-coil inductance, a
  resonance, or an imported ZMA file; an imported FRD file for its response), with Zobel and L-pad, an optimiser that keeps the
  amplifier above its minimum load, and the volts, amps, heat and capacitor rating of every part. Outputs: a schematic (SVG
  or print to PDF), a bill of materials and a parts list (CSV). The alignment and frequencies can be applied back to the PA
  system, the home speaker and the car's front speakers, which now take any alignment (default unchanged).
- **Tapered boxes and nesting (1.14 to 1.18):** a PA band's box or a home speaker can be a trapezoid (wide front, narrow back) or a tapered tower (wide bottom, narrow top) as well as a rectangle, with the angled panels, bevel angles, chamber partitions, rear and side ports, bracing and trapezoid drawings in the cut list, the 3D view and the SVG exports. Trapezoid panels, car wedge sides and horn sides are drawn with their true outline on the sheet layout and paired head to tail to save wood ([docs/tapered-boxes.md](docs/tapered-boxes.md)).
- **Compare crossovers (new in 1.13):** on the Crossover page, your drivers and crossover points through other orders (3rd against 4th), other alignments, or active against passive, drawn over the current crossover with a table of sum flatness, filter-sum deviation, polarity, group delay, stages or parts, passband loss, the amplifier load and the hottest part, and Use this ([docs/crossover-compare.md](docs/crossover-compare.md)).
- **Compare box types and find drivers for this box (new in 1.12):** on the box page, the same driver in sealed, ported, passive-radiator, band-pass, 6th- and 8th-order band-pass, transmission-line and TQWT boxes drawn over this one (Cookbook alignment or the same air) with a table of figures and Use this; and a ranking of every usable driver in the database for this box, with the figures behind a 0 to 100 score ([docs/compare-and-ranking.md](docs/compare-and-ranking.md)).
- **Driver database (new in 1.11):** your own drivers with manufacturer, series, model and every Thiele-Small number, searchable and filterable, favourites in green; import CSV, Driver Probe files or whole libraries; one driver picker on the box, home speaker and car pages, and Use in design everywhere ([docs/driver-database.md](docs/driver-database.md)). Measure a driver with the Driver Probe rig (USB or WiFi) and save it there ([docs/driver-probe.md](docs/driver-probe.md)).
- **Home speaker port position:** choose where the port goes (under the drivers, beside the top or lowest driver, or on the back
  wall) with offsets; it moves the hole in the cut list, baffle drawing and 3D view.
- **Folded horns:** tick **Fold the horn into the box** on a horn's box page and set the number of legs and the box depth. The
  horn path folds into stacked legs with U-turns inside one rectangular box (the horn width is its inside width, the height
  follows from the flare); the cut list gets the walls and one septum per fold, the Build page a side-view fold drawing (SVG) and
  the 3D view the septa. Front-loaded horns and scoops both fold. The simulation uses the legs and turns as built (a staircase of
  the flare); bend reflections, losses and the mouth's floor or corner loading are not modelled.
  **Tapered legs (scoop)** is a second fold style: each leg widens along its length (the flare's height at both ends) and the septa
  are sloped plates, cut to their slope length with the angle in the part name and drawn and shown tilted in 3D. The Scoop starting
  point is a rear-loaded, tapered, two-leg fold. When a fold does not work (too shallow, too many folds, an odd number of legs, a
  mouth too big for the width), the Result list recommends settings that do and a button applies them.
- **Start:** the installed app asks whether to run as a **desktop app** or in your **web browser** (a local page served only on
  your own computer; it closes itself when you close the tab). `--desktop` and `--web` on the command line skip the question.
- **Build:** wall material and sheet size, box shape and bracing, a cut list, baffle drawings, sheet layouts and a bill of
  materials (millimetres or inches), SVG and DXF files of the sheet layouts and baffles, and a print layout for PDF.
- **Brief:** describe a system, a box, a home speaker or a car install in words and a local [Ollama](https://ollama.com) model proposes three variants.
  The model only picks parts and sizes into a strictly checked schema; the same calculators as everywhere else judge the
  result. It can choose any box type: for a 6th- or 8th-order band-pass it names the passband (and layout) and the app sizes the box. Everything stays on your computer: only an Ollama server on `localhost` is ever contacted.
- **New look (1.39 to 1.44):** a sidebar for the four design modes, wizards and tools, a top bar with the Metric / Imperial
  switch and Save / Open project, and every page fitted to the window: settings in tabs, the 3D view always in view, plots
  under it and a strip of key readings (pass in green, faults in scarlet). The brand's logo and icons throughout.
- **Library and wizards (1.35 to 1.38):** save a PA box, home speaker, car sub, PA system or crossover to a library shared by
  every project, or as a file, and load it anywhere (undoable). Box, Crossover and System wizards build a design one step at
  a time on a copy, ending in save to the library, use in the design, or both.
- **Price list and Estimate / Invoice (1.21):** one price list for sheet goods and hardware, with your business details and
  logo; an estimate or invoice priced from the Build page's bill of materials, with labour, tax and fees
  ([docs/price-list-and-invoice.md](docs/price-list-and-invoice.md)).
- **Built as it will be (1.19, 1.20):** every datasheet number on a driver, real-size cut-outs and true-size drivers in 3D with
  a clearance check, port air speed and sizing, slot ports, a double baffle, and every horn built inside its cabinet
  ([docs/port-air-speed-and-double-baffle.md](docs/port-air-speed-and-double-baffle.md)). Braces and ports can be placed by
  hand in the 3D view.
- **Projects:** Save project and Open project write and read a `.ssd.json` file; the app also remembers your last
  project on its own.

Generic parts only: the driver classes are invented values, not products, and no brand, driver-model or named
sound-system claims are made. Levels and limits are small-signal calculations, not measurements: check anything you
build against real drivers and a real amplifier.

## The optional Brief panel (local AI)

The Brief panel lets you describe a design in plain words, for example "a slim floorstanding MTM tower for a living room,
ported, about 100 cm tall", and returns three variants to compare and load.

- **It is optional.** Everything else in the app, including every calculator, plot, cut list and export, works without it.
  If Ollama is not installed or not running, the panel just says so and the rest is unaffected.
- **The model runs on your computer.** It is a local [Ollama](https://ollama.com) model (`llama3.1:8b` is the tested one).
  Your brief and your design are never uploaded to an external AI service, and no account or API key is involved. The app
  only contacts an Ollama server on `localhost`.
- **The model does not do the engineering.** It only picks parts and sizes into a strictly checked schema; anything outside
  the schema is rejected. The same deterministic calculators used everywhere else in the app then judge each variant, and
  the warnings column shows what they found.
- **Its output is a starting point.** A small local model is not deterministic and sometimes proposes a poor design or
  refuses. Load a variant, then adjust it like any other design. Undo last load brings your previous design back.

## Estimates versus measurements

The app calculates; it does not measure.

- **Calculated estimates** come from lumped and one-dimensional models of ideal, lossless parts: Thiele-Small small-signal
  theory for the drivers and boxes, a one-dimensional horn model, Linkwitz-Riley crossovers, and simple rules for the room,
  baffle step and car cabin. They are good for comparing options and seeing how a change moves the result, and they are
  exact for the model, which is not the same as exact for a loudspeaker.
- **Measured performance** is what a real driver does in a real box in a real room: manufacturing spread between drivers,
  a voice coil that heats and changes its parameters, cone and surround behaviour at high excursion, leakage, box
  resonances and panel flex, port turbulence, diffraction, directivity, reflections and room modes. None of these are in
  the numbers, and any of them can move the result by several dB or shift a tuning frequency.
- **Levels and limits are small-signal.** Maximum levels, power and excursion figures assume a steady sine and unchanged
  parameters. There is no power compression, thermal model or protection limiter, so real systems will usually reach less
  than the estimate. Treat them as an optimistic upper bound.
- **Driver data decides the result.** Entered Thiele-Small values are used as given. Datasheet values are typical, not
  guaranteed, and a driver that is not broken in or is measured differently will not match. Where it matters, measure
  your own drivers.

Check anything you build against real drivers, a real amplifier and a measurement microphone before relying on it.

## Screenshots

| PA system | Box designer (ported) |
| --- | --- |
| ![PA system](docs/screenshots/system.png) | ![Box designer](docs/screenshots/box-ported.png) |

| Build: cut list and drawings | Home speaker |
| --- | --- |
| ![Build page](docs/screenshots/build.png) | ![Home speaker](docs/screenshots/home-speaker.png) |

![Car subwoofer](docs/screenshots/car.png)

More, by topic:

| 3D view, whole system | Build: cut list |
| --- | --- |
| ![3D view](docs/screenshots/build-3d.png) | ![Cut list](docs/screenshots/build-cutlist.png) |

| Build: baffle drawings | Build: sheet layouts |
| --- | --- |
| ![Baffles](docs/screenshots/build-baffles.png) | ![Sheets](docs/screenshots/build-sheets.png) |

| Home speaker build, exploded | Port position |
| --- | --- |
| ![Speaker build](docs/screenshots/speaker-build-3d.png) | ![Port position](docs/screenshots/speaker-port-position.png) |

| Car wedge enclosure | Brief (Ollama) |
| --- | --- |
| ![Car wedge](docs/screenshots/car-wedge-3d.png) | ![Brief](docs/screenshots/brief.png) |

| Driver Probe | Driver database |
| --- | --- |
| ![Driver Probe](docs/screenshots/driver-probe.png) | ![Drivers page](docs/screenshots/drivers-page.png) |

| Crossover: plots | Crossover: passive schematic |
| --- | --- |
| ![Crossover plots](docs/screenshots/crossover.png) | ![Crossover schematic](docs/screenshots/crossover-schematic.png) |

| Room: modes and sub positions | Listen |
| --- | --- |
| ![Room](docs/screenshots/room.png) | ![Listen](docs/screenshots/listen.png) |

| As built: the finished box against the design |
| --- |
| ![As built](docs/screenshots/as-built.png) |

| Directivity | Measured driver on a box |
| --- | --- |
| ![Directivity](docs/screenshots/directivity.png) | ![Measured](docs/screenshots/measured-driver.png) |

| Compare box types | Tapered tower |
| --- | --- |
| ![Compare box types](docs/screenshots/compare-box-types.png) | ![Tapered tower](docs/screenshots/tapered-tower.png) |

Every box type has its own screenshots in [docs/box-types.md](docs/box-types.md).

## Documentation

- [User Guide (PDF)](docs/User-Guide.pdf), also as a single-file [HTML](docs/User-Guide.html): install to reference tables, every page with screenshots.
- [Box types](docs/box-types.md)
- [The driver database](docs/driver-database.md)
- [The Driver Probe](docs/driver-probe.md)
- [Port air speed, slot ports, the double baffle and horns in their box](docs/port-air-speed-and-double-baffle.md)
- [Price list and Estimate / Invoice](docs/price-list-and-invoice.md)
- [The Brief in 1.22](docs/brief-1.22.md)
- [Changelog](CHANGELOG.md)

## Install

Run `Sound System Designer_1.58.1_x64-setup.exe` (a per-user installer: no administrator rights, adds a Start menu entry
and a desktop shortcut, and an uninstaller in Settings, Apps). It is not code-signed, so Windows SmartScreen will warn on
the first run: choose More info, Run anyway. It needs the Microsoft WebView2 runtime, which Windows 11 includes.

To use the Brief panel, install Ollama and pull a model once: `ollama pull llama3.1:8b`.

### Run it in a browser instead

The same app runs in any current browser, with no installer and on any operating system. You need [Node.js](https://nodejs.org) (LTS) and git:

```
git clone https://github.com/spinsycle/sound.system.designer.git
cd sound.system.designer
npm install
npm run dev
```

Open the address it prints (normally `http://localhost:5173`). Keep the terminal open; Ctrl+C stops it. To serve a
production build instead, run `npm run build` and then `npx vite preview packages/app`.

Limits compared with the desktop app:

- **Files go through the browser.** Save project and every export are downloads to your Downloads folder (no Save As
  dialog unless your browser is set to ask), and Open project is a file picker.
- **Your last project is kept in the browser's own storage.** It is per browser and per address, and clearing site data
  deletes it. Use Save project for anything you want to keep.
- **The Brief panel talks to Ollama from the page.** Ollama must be running on the same computer, and it only accepts
  pages served from `localhost` unless you set `OLLAMA_ORIGINS`. Serving the app from another machine or a public
  address will not reach your Ollama without that change, and a model on another machine is not supported.
- **No installer, Start menu entry or desktop shortcut.** You start the server each time.
- **Printing to PDF** uses the browser's print dialog, so margins and page size depend on the browser.

## Use

1. **System** page: pick a starting point or build your own bands; each band's box opens on its own page. For a stereo
   speaker switch to **Home speaker** at the top, pick a starting point and press Load it. For a car, switch to **Car
   subwoofer**, pick a starting point and press Load it.
2. **Build** page: choose Millimetres or Inches, wall material, sheet size (fractions like 3/4 or 1 1/2 work in inches), box proportions and bracing; read the cut list; save SVG, DXF or CSV
   files, or print to PDF.
3. **Brief** (top of every page except Build: PA system, box, Home speaker, Car subwoofer and Crossover): type what you need, press Design 3 variants, compare the table, Load one.
   Undo last load brings your previous design back.
4. **Price list** and **Estimate / Invoice** (sidebar): enter your prices and business details once, then print or save a priced
   estimate or invoice for the project, with your own lines, labour and fees.

## Known limits

- The horn simulation is one-dimensional and lossless, half space only: no bends, directivity or losses. The response is
  radiated power.
- Systems use ideal active crossovers (the Crossover page designs real circuits and networks, the other pages assume the
  ideal), identical drivers per band summed as one source (optimistic for wide arrays), and small-signal limits (no power
  compression or limiter).
- The Crossover page models each driver as a level, a low corner, a roll-off, Re, Le and a resonance, or from an imported
  response and impedance file; it does not use the full box models of the other pages. A passive network assumes an ideal
  amplifier (no output impedance or cable), designs every way on its own (a band-pass is a high-pass then a low-pass, left to
  the optimiser), stops at order 4 and cannot build an even-order Chebyshev; inductor resistance is an estimate; the
  state-variable stage is drawn as blocks. A project saved by 1.10 has file version 3 and is refused by older versions.
- Cut lists use butt joints and rectangular boxes; horn side panels are cut as bounding rectangles; hole sizes and the
  driver's displacement are estimates.
- The sheet layout is a simple heuristic, not an optimal nesting.
- The Brief model is not deterministic and sometimes gives a poor or refused design; the warnings column is the
  calculators judging it.
- Home speakers use an ideal crossover (the Crossover page has the parts), directivity is a piston-on-a-baffle estimate (no cabinet depth, no
  cone breakup unless measured), and build a ported slot with front ports. A project saved by
  1.2 does not open in 1.1 (the file version is 2); 1.1 files open in 1.2.
- Car audio: the cabin gain is a generic rule of thumb per vehicle type, not a measurement of any car; the sub's limits
  are for a steady sine (an amplifier matched to them looks small beside the driver's rating); the front speakers sit in a
  sealed box of the air you give them (a real door leaks); a wedge has no bracing and plain butt joints; no battery sag,
  no time alignment, no rear speakers. A project saved by 1.3 opens in 1.2 as a PA system (the car install is ignored)
  and 1.1 refuses it (file version 2).
- Windows only for now. Lengths on the Build page and in the exported files can be millimetres or inches; the box pages (volumes, areas, port sizes) stay metric.

## Develop

```
npm install
npm run dev         the designer in a browser, with live reload
npm run gate        type check + tests + production build
npm run mutation    breaks each formula in turn and requires the gate to fail (over ten minutes for the full list;
                    npm run mutation -- cabinet brief   only the files whose path contains a word; not while `npm run dev` is open)
npm run sync-vectors
npx tauri build     the Windows installer (needs Rust, stable MSVC); output in src-tauri/target/release/bundle/nsis/
```

Layout:

```
packages/physics/   pure TypeScript, no UI: drivers, sealed, ported, bandpass, horn, hornsim, power, crossover, box,
                    impedance, system, room, level, cabinet; tests assert the shared physics vectors and the plugin's numbers
packages/app/       the designer: Vite + React, plots as plain SVG, three.js for the 3D view
  src/model.ts, system.ts      one design and the whole system (pure)
  src/build.ts, buildlist.ts   cut list, sheets, bill of materials (pure); export.ts, layout3d.ts (pure)
  src/brief.ts, ollama.ts      the Ollama brief: schema, strict validators, prompt, client and runner
  src/briefhome.ts             the same for a home speaker and a car install
  src/projectfile.ts           the project file; desktop.ts is the only place that knows about the desktop shell
src-tauri/          the Tauri v2 shell: window, native Save and Open, and an HTTP client for Ollama
tools/              sync-vectors, parity dump (builds the plugin's C++ headers), mutation-check
```

Conventions: SI units inside the libraries; everything is evaluated in the frequency domain; `test-vectors.json` and
`parity.jsonl` are generated and never hand-edited (a formula change starts in the shared spec's `reference_vectors.py`).
A real-model prompt check: `OLLAMA_EVAL=1 npx vitest run brief-eval`.

Sibling of the Sound System VST3 plugin (not published): two independent products that implement one shared physics spec
and assert the same test vectors. The `sync-vectors` and `parity-dump` tools in `tools/` regenerate test data from that
spec and plugin, which are not part of this repository; the generated files they produce are committed, so
`npm test` runs without either.

## Licence

GNU Affero General Public License, version 3 only (`LICENSE`). Third-party components are listed in
`THIRD-PARTY-NOTICES.md`. If you run a modified version as a network service, the AGPL requires you to offer its source;
the source of this version is this repository.
