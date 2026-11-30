# Sound System Designer 1.44.0

Windows desktop app (also runs in a browser) for designing loudspeaker enclosures, whole PA systems, home speakers, car installs and crossovers from real driver numbers. This release rolls up everything since 1.18.0.

**Download:** `Sound System Designer_1.44.0_x64-setup.exe` (3.5 MiB, per-user installer, unsigned: if SmartScreen warns, choose More info, then Run anyway).
SHA-256: `5c47acb65c2ecabe5d3a891cd4bd9d8322cfdea5526f17db332292298d41ec5e`

## What is new since 1.18.0

### Built as it will be (1.19, 1.20)
- Every number on a driver datasheet in the driver form: power MAX, voice coils, frame and bolt circle sizes, flange, weight, price.
- A database driver's own cut-out sets the baffle hole; drivers drawn true size in 3D, with a **clearance check** against walls, braces, ports and other drivers.
- **Port air speed** at the design power, with automatic port sizing for 17 m/s; **slot ports** along a wall; a **double baffle**; every horn built inside its cabinet.
- Every starting point builds with no warning and no clash.

### Price list and Estimate / Invoice (1.21)
- One price list for every project (sheet goods, port tube, hardware, your business details and logo).
- An estimate or invoice priced from the Build page's bill of materials, with custom lines, labour, sales tax and fees. Project file version 5.

### The Brief learns everything (1.22)
- The local Brief knows every setting added since 1.4, can name your database drivers, and has its own panel on the Crossover page.

### 3D editor
- The 3D view docked beside the settings, one entry per different cabinet, hideable walls.
- **Braces and front ports placed by hand** in the 3D view: pick, drag or type, reset; a port too close to a wall or driver is warned.

### Library and wizards (1.35 to 1.38)
- A **Library** of saved PA boxes, home speakers, car subs, PA systems and crossovers, shared by every project and exportable as files.
- **Box, Crossover and System wizards** that build a design step by step on a copy, ending in save to library, use in the design, or both. Every load is undoable.

### New look (1.39 to 1.44)
- Sidebar navigation and a top bar with the Metric / Imperial switch and Save / Open project.
- Every page fits the window: tabs with their settings, the 3D view always in view, plots filling the space, and a readings strip (pass in green, faults in scarlet).
- User Guide 1.42 rewritten for the new layout, every screenshot retaken.
- Brand kit: the Sound System Designer wordmark in the sidebar and About page, new app, installer and taskbar icons for light and dark Windows themes, and the wordmark as the price list's default logo.

## Documentation (updated 2026-11-30)
- **User Guide 1.44.0** (148 pages, [PDF](User-Guide.pdf) and [HTML](User-Guide.html)): a new cover in the brand's look, headings in Barlow Semi Condensed, and every screenshot retaken in 1.44.0 with the new logo.
- **README:** the wordmark banner at the top and all 35 screenshots refreshed. The passive radiator and transmission line shots now show the current layout.
- **Social preview:** remade from the new screenshots.
- No change to the app or the installer: the download above is the same file.

## Compatibility
- Project files are version 5. Older files open unchanged (an empty estimate for files before 1.21).
- Results for existing designs are unchanged, except where a fix is listed in the [CHANGELOG](../CHANGELOG.md).

## Known limits
- Every number is a calculated estimate from a simplified model, not a measurement. See the disclaimer in the README.
- Windows installer is unsigned. Not run on a clean PC by the author before release.

Full history: [CHANGELOG.md](../CHANGELOG.md). User Guide: [PDF](User-Guide.pdf).
