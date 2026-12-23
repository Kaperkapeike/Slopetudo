export const StainMarkerEditHelp = `
Simulated stain/particle markers (experimental)

This editor places SIMULATED markers on the map. They are stored locally in
Valetudo and are NOT sent to the robot. No effect on cleaning behavior is
confirmed or implied.

- Select a marker type and press Add to place a marker at the current map center.
- Drag a marker to move it. Tap a marker to select it, then use the delete
  icon above it to remove it.
- Press Save to persist the simulation. Refresh reloads the saved state,
  Clear removes all markers from the editor (Save to persist the removal).

Marker types and their status:
- 139 Stain, 202 Solid liquid, 205 Particles area, 206 Stubborn stain:
  types the firmware detects with its camera AI.
- 173, 214-217: internal variants the firmware creates by reclassifying
  detected markers (internal reclassification by the firmware).

As of firmware 4.3.9_1782 no write path to create these markers on the robot
is confirmed.
Markers detected by the robot itself remain visible on the map and are
distinguishable from these simulations (prefix "SIM").
`;
