export const MapAnnotationsHelp = `
## Map Annotations

Map annotations are the generic concept to house any kind of "there is something on the map the robot needs to be aware of, which might not be reliably auto-determined".
For example, depending on firmware support, that could be a passable threshold, a curtain, a ramp or similar.

These things existing in the map make the firmware behave differently in some way relating to the location they're at.
It might then take a specific path or trust its obstacle avoidance less or really anything like that.

Specifically:

#### Thresholds

Thresholds hint the firmware that the obstacle it is seeing is actually something it can cross if it just tries harder.
Without the annotation, it might not realize that it can.

#### Unpassable thresholds

Unpassable thresholds mark a line that the robot must not cross, for example at the edge of an area it would fall off of or get stuck at.
While cleaning, the robot plans its route around such a threshold instead of trying to climb over it.
They are edited like regular thresholds: add one, then drag, rotate or delete it using the handles on the line.
Unpassable thresholds are drawn in red with a dashed outline so you can tell them apart from the green, passable thresholds.

#### Ramps

Ramps hint the firmware that there is a working dedicated path to take to reach a specific area.
Without the annotation, it might not realize that it exists.

#### Curtains

Curtains hint the firmware that the obstacle it is looking at actually isn't one and that it can just drive into it.
Without the annotation, it doesn't realize that that is the case.



### Furniture (Slopetudo addition)

Place and edit furniture markers here as well. Furniture is manually placed by
you and is **distinct from automatically detected obstacles** (which are
detected by the robot's AI camera during cleaning).

- **Add Furniture**: Use "Add" and pick the furniture type; the marker is
  placed at the current viewport center.
- **Move / Rotate / Resize / Delete**: Drag the marker, use the rotate handle
  (top-right corner icon), the scale handle (bottom-right corner icon) or the
  delete handle (top-left corner icon).
- **Save**: Sends the furniture list to the robot together with your map
  annotations. Saving always replaces the full list.

Furniture markers are an **experimental feature** and must be enabled in the
experimental settings. Furniture editing requires the robot to be **docked**.

`;
