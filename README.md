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

Other robots, models and firmware versions are **untested**. Features are capability-gated and
default-off, so they should simply stay invisible on unsupported models — but expect rough edges.
Use at your own risk; read [SECURITY.md](SECURITY.md) and the upstream project first.

## What's new, and where

| Feature | Where in the UI | Where in the code | Verified on the L40 |
|---|---|---|---|
| Carpet editing (rectangles, round carpets) | Map Management → **Virtual Restrictions** (Add menu) | `backend/.../dreame/capabilities/DreameMapCarpetCapability.js`, `frontend/src/map/structures/client_structures/CarpetClientStructure.ts` | ✅ live-verified |
| Furniture markers (21 types, rotate/resize/delete) | Map Management → **Map Annotations** (dedicated Furniture button) | `DreameMapFurnitureCapability.js`, `FurnitureClientStructure.ts` | ✅ live-verified (write path confirmed on the L40) |
| Extended map annotations: unpassable thresholds, curtains, ramps | Map Management → **Map Annotations** | `DreameMapAnnotationsCapability.js`, `DreameMapParser.js` | ✅ live-verified incl. reboot persistence |
| Room settings: room types, per-room cleaning profiles, cleaning order, room names | Map Management → **Segment Management** (experimental toggle, off by default) | `DreameMapSegmentTypeCapability.js`, `DreameRoomCleaningProfiles.js` | ✅ live-verified (reading and saving) |
| Cleaning templates (save/edit/re-run cleaning jobs) | Home page → **Quick access** card | `backend/.../core/capabilities/CleaningTemplatesCapability.js`, `frontend/src/components/SaveCleaningTemplateDialog.tsx`, `frontend/src/controls/CleaningTemplatesCard.tsx` | ✅ |
| File-based map editor (PNG layers, snapshots, segments, walls/doors) | Map Management → **Karte bearbeiten** | `MapPixelEditCapability.js`, `MapStructureEditCapability.js`, `frontend/src/map/PixelEditorPage.tsx` | ⚠️ experimental, work in progress |
| Stain marker simulation (display only) | Map Management → **Stain Marker Simulation** (experimental toggle) | `MapStainMarkerCapability.js`, `StainMarkerClientStructure.ts` | n/a (Valetudo-local simulation, no firmware write) |

All features are **local-only** and **additive**: upstream files are only extended with
capability-gated branches, new files and optional props — never restructured — so upstream updates
merge cleanly. Repeated logic lives in shared fork-owned building blocks:

- `backend/lib/robots/dreame/DreameMapEditHelper.js` — MIoT map edit writes (action call, response/
  firmware error handling, timeout, map refresh) and Valetudo→Dreame coordinate conversion
- `backend/lib/core/capabilities/ExperimentalToggle.js` — experimental feature toggles
- `frontend/src/api/hooks.ts` → `useMapStructureMutation` — map structure mutations
- `frontend/src/map/utils/structureConversions.ts` — client structure → Valetudo object conversion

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
