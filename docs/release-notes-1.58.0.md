# Sound System Designer 1.58.0

Windows desktop app (also runs in a browser) for designing loudspeaker enclosures, whole PA systems, home speakers, car installs and crossovers from real driver numbers. This release rolls up everything since 1.44.0.

**Download:** `Sound System Designer_1.58.0_x64-setup.exe` (3.5 MiB, per-user installer, unsigned: if SmartScreen warns, choose More info, then Run anyway).
SHA-256: `2b847347b382ab04597126d76e59f6405b5c91ae440383bae20987bc3330aa4e`

## What is new since 1.44.0

### Placement and panels (1.45 to 1.49)
- Thin flat stock down to 1/16 in for desktop speakers; a board thickness per panel, with its own sheet layout and bill of materials line.
- Drivers, passive radiators and ports on any wall, dragged in the 3D view or typed.
- Resize a box by dragging a face: it keeps its air, and you can lock width, height or depth.

### Closer to a real box (1.50 to 1.52)
- Baffle edge diffraction from where each driver sits.
- A Directivity tab: polar maps, spin curves, directivity index, and an export for VituixCAD.
- Voice-coil inductance in every box response, and the port as a tube with its resonances.

### Measurements (1.53, 1.56)
- Measured response (FRD) and impedance (ZMA) on a driver, spliced onto the simulated box.
- **As built:** a measured impedance of the finished box is fitted for volume, tuning and leakage, with port advice.

### Room and ears (1.54, 1.55)
- Floor, wall, edge and corner placement; a Room page with room modes and a sub position search.
- A Listen page: your own audio file through up to three designs and the bare file, level matched.

### Export and upkeep (1.49.1, 1.57, 1.58)
- Export to WinISD (project and driver files).
- The web version keeps your work between starts and is locked to your own computer.
- Code split in two for maintenance; nothing you can see changed in 1.58.

## Compatibility
- Project files can be version 9 (measured curves); an older app refuses the files it cannot read instead of dropping data.
- Designs saved before 1.50 and 1.52 keep their old baffle step and no inductance until you switch them on.

## Known limits
- Every number is a calculated estimate from a simplified model, not a measurement. See the disclaimer in the README.
- Windows installer is unsigned and has not been run on a clean PC.

Full history: [CHANGELOG.md](../CHANGELOG.md). User Guide: [PDF](User-Guide.pdf).
