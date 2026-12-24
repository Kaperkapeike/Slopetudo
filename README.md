<div align="center">

# Slopetudo — AI-slopped Valetudo

A fork of [Valetudo](https://github.com/Hypfer/Valetudo) with experimental Dreame L40 Ultra features,
designed, implemented and reviewed sloppy and annoyed.

</div>

## ⚠️ Test status

Tested **only** on one robot:

| | |
|---|---|
| Robot | Dreame L40 Ultra (`dreame.vacuum.r2492`) |
| Firmware | 4.3.9_1782 |
| Base | Valetudo `2026.12.0` |

Features were live-verified on the `2026.10.0`-based build; the `2026.12.0` rebase is
code-identical for the additions (upstream's new per-key map annotation write path is kept,
our payload normalization is additive) but not yet re-verified on the robot.

Other robots, models and firmware versions are **untested**. Availability depends on robot capabilities; experimental tools may need to be enabled first. Expect rough edges.
Use at your own risk; read [SECURITY.md](SECURITY.md) and the upstream project first.

## Features in detail

### Cleaning templates and quick access

Save a cleaning job and run it again from the **Quick access** card on the home screen. Templates can describe a full cleanup, selected rooms or zones, together with supported settings such as iterations, presets, cleaning route and selected robot options. You can rename, edit and delete templates, and adjust room or zone selections on the map.

Templates use the robot's existing capabilities. Available options depend on the robot; when a template temporarily changes settings, Slopetudo attempts to restore their previous values after the cleanup ends. Verify the settings on your own device, particularly after an interrupted run.

### Room management

The segment management view brings room names, room types, per-room cleaning settings and the saved cleaning order together. Depending on the robot and enabled capabilities, you can inspect and edit these settings, and hide or show rooms without deleting their map geometry.

Room-type management is experimental and must be enabled in the robot's experimental settings. Profile and order behavior was exercised on the L40; the firmware may report an updated order only after the robot returns to the dock. Room-type editing works on the tested L40; the control is still marked experimental.

### Carpets, furniture and annotations

- **Carpets:** mark rectangular or round carpets in **Map Management → Virtual Restrictions**. The robot treats these areas as carpets and applies its configured carpet behavior—for example, stronger suction, stopping the side brush or lifting the mops. This is especially handy when the carpet sensor is broken or misses a carpet.
- **Furniture:** add, move, rotate, resize and remove furniture markers in **Map Management → Map Annotations**. For now, they are experimental map decorations with no known practical effect on cleaning. Furniture management is off by default.
- **Annotations:** experiment with thresholds, unpassable thresholds, curtains and ramps in the map annotation editor. Saving and persistence after reboot were checked on the tested L40, but their practical effects are still experimental.

Carpet and furniture edits were also tested on the L40. Other models are still untested.

### Map snapshots and the experimental map editor

Create a map snapshot on the robot and restore a saved snapshot from map management. **Restoring replaces the current map and requires a robot reboot** before the firmware reloads the restored files. Keep an independent backup as well; snapshots are stored on the robot.

Got a strange wall, a stuck map fragment or an area the robot got wrong? The experimental **Karte bearbeiten** editor is meant to let you remove the affected part so the robot can map it again. It offers brush, line, rectangle and area tools, along with zoom, pan, undo and access to snapshots.

This editor is built for Dreame map data, not robots from other manufacturers. It was developed for the L40 Ultra and may also work on the X40 or other Dreame models, but those have not been tested. It works directly on stored map data, is disabled by default and is still a work in progress. Remapping and persistence need more testing, so save a snapshot and keep a separate backup before trying it.

### Add a zone during cleaning

Forgot a spot? On supported robots, draw **one** extra zone while a cleanup is running and tap **Add zone**. The submitted area is shown on the map. This adds a zone, not a room, and behavior can vary with the firmware.

### Retry blocked areas later

In **Experimental Settings**, **Obstacle Retry Clean Later** is intended to make the robot skip areas blocked by temporary obstacles, such as people or pets, and try them again later. **We do not yet know whether it actually works.** It depends on the firmware and should be tested separately from CleanGenius.

### CleanGenius and device options

If your robot supports it, you can control CleanGenius and related options such as automatic re-cleaning, re-washing and stain recognition from one place. CleanGenius controls suction, water level and room settings automatically. **Set a room type for every room before using it**—otherwise the robot can behave really dumb and do a terrible job cleaning. Slopetudo includes working room-type management on the tested L40; it is currently marked experimental. Some of these options are experimental; availability depends on the robot and firmware.

Robot options also organize supported controls for navigation, obstacle avoidance, cleaning routes, mop behavior, carpets and the dock. On compatible devices, camera streaming uses Valetudo’s separate Duststreaming component and requires additional setup. These controls expose capabilities of the device; their presence does not mean every setting is new to Slopetudo or available on every robot.

## What's new, and where

| Feature | Where in the UI | Where in the code | Verified on the L40 |
|---|---|---|---|
| Carpet editing (rectangles, round carpets) | Map Management → **Virtual Restrictions** (Add menu) | `backend/.../dreame/capabilities/DreameMapCarpetCapability.js`, `frontend/src/map/structures/client_structures/CarpetClientStructure.ts` | ✅ live-verified |
| Furniture markers (21 types, rotate/resize/delete) | Map Management → **Map Annotations** (dedicated Furniture button) | `DreameMapFurnitureCapability.js`, `FurnitureClientStructure.ts` | ✅ live-verified (write path confirmed on the L40) |
| Extended map annotations: unpassable thresholds, curtains, ramps | Map Management → **Map Annotations** | `DreameMapAnnotationsCapability.js`, `DreameMapParser.js` | ✅ live-verified incl. reboot persistence |
| Room settings: room types, per-room cleaning profiles, cleaning order, room names | Map Management → **Segment Management** (experimental toggle, off by default) | `DreameMapSegmentTypeCapability.js`, `DreameRoomCleaningProfiles.js` | ✅ live-verified (reading and saving) |
| Cleaning templates (save/edit/re-run cleaning jobs) | Home page → **Quick access** card | `backend/.../core/capabilities/CleaningTemplatesCapability.js`, `frontend/src/components/SaveCleaningTemplateDialog.tsx`, `frontend/src/controls/CleaningTemplatesCard.tsx` | ✅ |
| Experimental Dreame map editor (remove erroneous areas for remapping, snapshots) | Map Management → **Karte bearbeiten** | `MapPixelEditCapability.js`, `frontend/src/map/PixelEditorPage.tsx` | ⚠️ experimental, work in progress |

Slopetudo runs locally and is maintained as a separate Valetudo fork. Shared fork-owned building blocks include:

- `backend/lib/robots/dreame/DreameMapEditHelper.js` — MIoT map edit writes (action call, response/
  firmware error handling, timeout, map refresh) and Valetudo→Dreame coordinate conversion
- `backend/lib/core/capabilities/ExperimentalToggle.js` — experimental feature toggles
- `frontend/src/api/hooks.ts` → `useMapStructureMutation` — map structure mutations
- `frontend/src/map/utils/structureConversions.ts` — client structure → Valetudo object conversion

## Installation

Slopetudo is a replacement Valetudo build, not a standalone robot firmware. You need a compatible, rooted robot with Valetudo already installed. Follow the [upstream Dreame installation documentation](docs/pages/installation/dreame.md) and make sure you have a working recovery path and a backup before replacing anything.

Use a release intended for your robot's architecture when one is available. The ARM64 build instructions below produce a single executable. Consult [Valetudo's security guidance](SECURITY.md) before exposing the interface to a network.

## Building

For an ARM64 single-file build:

```sh
npm ci
npm run build_openapi_schema
npm run build --workspace=frontend
npm run build_aarch64 --workspace=backend
```

The result is `build/aarch64/valetudo`. Installation on Dreame robots follows the upstream
instructions: [docs/pages/installation/dreame.md](docs/pages/installation/dreame.md).

## License & attribution

Apache-2.0, like upstream. All credit for Valetudo goes to
[Hypfer](https://github.com/Hypfer/Valetudo) and the Valetudo contributors — this fork only adds
features on top, and upstream is the authoritative project for everything not listed here.
Not affiliated with Dreame.
