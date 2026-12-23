export const VirtualRestrictionEditHelp = `
## Virtual Restriction Management

Virtual restrictions are things such as virtual walls, no go areas or no mop areas, that either stop your robot
from driving somewhere all the time or just conditionally (e.g. when there's a specific attachment such as the mop attached to it).

You can use virtual restrictions to protect your fragile furniture from your robot or your fragile robot from your furniture.

Not all firmwares support all of those. Also, usually, there's a firmware-determined limit on how many virtual
restrictions you can have.


Keep in mind that while these work great most of the time, robots may sometimes forget where they are and then start
driving around not knowing anything about any of the previously configured virtual restrictions.
Make sure that they're not the only thing preventing a disaster.


Note that you won't see any map updates while editing unless you press refresh.
Therefore, don't forget to click save before refreshing and/or leaving this page to commit your changes.



### Carpets (Slopetudo addition)

Place and edit manually added carpets here as well. Carpets are placed by you
and intentionally influence cleaning behavior (e.g. mop lifting on carpets).
They are **distinct from automatically detected carpets**, which the robot
reports itself.

- **Add Carpet / Round Carpet**: Use "Add" and pick the entry; the carpet is
  placed at the current viewport center. Round carpets are an ellipse
  inscribed in the bounding box.
- **Move / Resize / Delete**: Drag the carpet, use the scale handle
  (bottom-right corner icon) or the delete handle (top-left corner icon).
- **Save**: Sends the carpet list to the robot together with your virtual
  restrictions. Saving always replaces the full list.
- Carpets affect where the robot lifts the mop and how it navigates. Only
  mark areas that are actual carpets.
- User-marked no-carpet zones (which suppress auto-detected carpets) are
  shown on the map but cannot be edited here.

`;
