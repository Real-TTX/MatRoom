# The plan of a floor (`Floor.Content`)

One JSON object per floor (`jsonb`). The server checks and normalises every plan it stores (`Services/Plans/PlanContent.cs`), the same way for the editor,
the AI and the templates. The editor (`wwwroot/js/plan/*.js`) and the 3D view read exactly this; nothing else describes a plan.

**Units:** centimetres. **Coordinates:** the plan seen from above, `x` to the right, `y` downwards (screen coordinates). The 3D view maps `(x, y)` to
`(x, height, y)`: `y` of the plan is `z` in three.js, the height is `y`.

```json
{
  "v": 1,
  "walls":    [ { "id": "w1", "a": [0, 0], "b": [500, 0], "t": 24, "h": 0, "sides": { "n": { "finish": "brick", "color": "#a4553b" }, "o": null } } ],
  "openings": [ { "id": "o1", "wall": "w1", "type": "door", "at": 120, "w": 90, "h": 210, "sill": 0, "flip": false, "side": false } ],
  "rooms":    [ { "id": "r1", "name": "Wohnzimmer", "type": "living", "pts": [[0,0],[500,0],[500,400],[0,400]], "floor": "oak", "wall": "#f3f0ea", "finish": "wallpaperLinen" } ],
  "items":    [ { "id": "i1", "kind": "sofa", "x": 250, "y": 300, "r": 0, "w": 220, "d": 95, "h": 82, "color": "#8b8f97" } ],
  "underlay": { "image": 12, "x": 0, "y": 0, "scale": 1.0, "opacity": 0.45, "visible": true }
}
```

| Field | Meaning | Rules |
| --- | --- | --- |
| `v` | version of the format | always `1` |
| `walls[].a`, `.b` | the two ends of the centre line | numbers in ±100 000; `a` ≠ `b` |
| `walls[].t` | thickness | 1 – 100 (default 12, outer walls 24–36) |
| `walls[].h` | height | 0 = the ceiling height of the floor, else 1 – 1 000 |
| `walls[].sides` | the finish of each face of the wall: `n` = the face towards the wall normal `(−dy, dx)`, `o` = the other one; each `{ finish, color }` or `null` (= like the room beside it) | optional; finishes from `Catalog.WallFinishes` |
| `openings[].wall` | the wall it sits in | an id of `walls` |
| `openings[].type` | `door`, `doubleDoor`, `slidingDoor`, `opening`, `window`, `windowFloor` (French window) | allow-list (`Catalog.OpeningTypes`) |
| `openings[].at` | distance from `a` of the wall to the **centre** of the opening | 0 – wall length; the opening is clamped inside the wall |
| `openings[].w`, `.h`, `.sill` | width, height, height of the lower edge | 10 – 1 000, 10 – 1 000, 0 – 500 |
| `openings[].flip` | false: the leaf swings towards the wall normal `(−dy, dx)` = the right-hand side walking from `a` to `b` on the screen; true: the other side | |
| `openings[].side` | the hinge is at the other end (left ↔ right) | |
| `rooms[].pts` | the outline, at least 3 corners, clockwise or not | ≤ 200 corners |
| `rooms[].type` | `living`, `kitchen`, `dining`, `bedroom`, `kids`, `bathroom`, `wc`, `hallway`, `office`, `storage`, `utility`, `balcony`, `garage`, `other` | allow-list (`Catalog.RoomTypes`) |
| `rooms[].floor` | the floor covering | allow-list (`Catalog.Floorings`) |
| `rooms[].wall` | colour of the walls inside the room | `#rrggbb` |
| `rooms[].finish` | the finish of the walls inside the room: `paint`, `plaster`, `limewash`, `wallpaperStripes`, `wallpaperDamask`, `wallpaperFloral`, `wallpaperGeometric`, `wallpaperLinen`, `wallpaperLeaves`, `wallpaperArtDeco`, `brick`, `brickWhite`, `stoneWall`, `concreteWall`, `marbleWall`, `woodPanel`, `woodSlats`, `wainscoting`, `tilesSquare`, `tilesSubway`, `tilesZellige` | allow-list (`Catalog.WallFinishes`), default `paint` |
| `items[].kind` | a piece of furniture of the catalog | allow-list (`Catalog.Items`) |
| `items[].x`, `.y` | the centre | ±100 000 |
| `items[].r` | rotation in degrees, clockwise seen from above; at 0 the back of a piece is towards −y and its front faces +y | normalised to 0 – 360 |
| `items[].w`, `.d`, `.h` | width (along x before rotation), depth (along y), height | 1 – 2 000 |
| `items[].color` | the main colour | `#rrggbb` |
| `items[].elev` | height above the floor (a wall cabinet, a shelf) | 0 – 500, optional |
| `underlay` | a picture under the plan (a sketch to trace) | `image` = an id of `ProjectImage` of the same project; `scale` = cm per pixel of the picture |

**Ids:** letters, digits, `_ . -`, at most 40 characters, unique across the whole plan. New ids from the editor look like `w-k3f9a`, from the AI like `ai_w1`.

**Limits:** 2 000 walls, 1 000 openings, 300 rooms, 2 000 items, 2 MB as JSON. Names and labels: at most 80 characters, no control characters.

**A wall face shows** its own finish (`sides.n` / `sides.o`), else the finish and colour of the room beside it, else the outside plaster (`model.faceOf`, `view3d.faceFinish`).

**What the code derives (never stored):** the area of a room (shoelace formula, m²), its perimeter, the wall pieces around the openings in 3D, the wall length labels.
