# The editor (`/Plan/{project}/{floor}`)

Plain JavaScript ES modules in `src/MatRoom/wwwroot/js/plan/`, no build step, no CDN. The page writes three JSON blocks the scripts read (never executed: the CSP
forbids inline script and inline style; scripts set styles through the CSSOM, `el.style.setProperty(...)`, SVG uses presentation attributes like `fill="…"`):

- `#plan-data`: `{ project: { id, name }, floor: { id, name, level, ceiling, wallThickness, revision }, floors: [{ id, name, level }], plan: { … }, ai: true|false, readonly: false }`
- `#plan-catalog`: the catalog of `Services/Plans/Catalog.cs` (`model.catalog()` reads it)
- `#mr-texts`: every `Js.*` text (`texts.js` → `t('Js.Plan2d.Wall')`)

## Modules

| Module | Owns |
| --- | --- |
| `model.js` | the plan format (docs/PLAN-FORMAT.md) and pure geometry: lengths, polygons, snapping, formatting, the catalog, `newItem/newOpening/newRoom` |
| `store.js` | the state: plan, selection, undo/redo, previews during a drag (`begin/preview/commit/cancel`), events; runs `rooms.js` on every change of the walls |
| `rooms.js` | rooms that follow their walls: the faces of the wall graph, a room bound to its face (`boundFace`) takes the new inside of it when walls move (`followWalls`), new enclosed areas get a room (`autoRooms`), `fitRoom` for the inspector |
| `texts.js` | `t(key, …args)` |
| `view2d.js` | the plan in SVG and every tool on it |
| `symbols2d.js` | the furniture seen from above (one function per kind, a box for an unknown kind) |
| `view3d.js` | the plan in three.js: walls with their openings, floors, furniture, light, the cameras, pictures |
| `textures.js` | the surfaces painted on a canvas: floorings and wall finishes (3D textures and the previews of the inspector) |
| `furniture3d.js` | the furniture as 3D shapes (one builder per kind, a box for an unknown kind) |
| `editor.js` | the page: top bar, tool bar, inspector, catalog, floors, saving (conflicts, offline), 2D ⇄ 3D, the AI panel, the journal |
| `viewer.js` | the public page of a shared project (`/s/{token}`): 2D and 3D read-only |

## Rooms and walls (`rooms.js`)

The centre lines of the walls form a graph (split where an end meets a wall or two walls cross; loose ends dropped); its faces are the areas the walls enclose.
The **inside** of a face is the face with every side moved in by half the thickness of its wall. A room is **bound** when its outline is the inside of a face
(within 4 cm; the centre lines count too, for older plans); a room drawn freely (a zone in an open space, a balcony without walls) is not and stays where it is.

- `store.update` and `store.preview` call `followWalls(before, draft)` when the walls changed: a bound room takes the inside of the face that continues its face
  (the most walls in common, preferring one with the old label point). Two bound rooms in one face (the wall between them removed) merge: the bigger keeps it.
- `store.update` and `store.commit` call `autoRooms(before, draft, newRoom)`: a new face without a room gets one; a face inside a room of before (a wall drawn
  across it) takes that room's type, floor and walls. `replace` (the AI, a reload) takes a plan as it is.
- The inspector of a room says whether it follows its walls; a free room inside walls offers "Fit to the walls" (`fitRoom`).

In 3D a door (sill < 5 cm) gets a threshold with the floor of a room beside it, and a wall is cut into pieces where the room in front of a face changes, so a
long wall of a flat shows each room's finish only in that room.

## `view2d.js`

```js
import { createView2d } from './view2d.js';
const view = createView2d(host, store, {
  readonly,                 // no tools but select/pan; nothing changes
  imageUrl: id => '/img/12',// the address of an underlay picture
  onStatus: text => {},     // a hint for the status line ('' clears)
  onToolEnd: () => {},      // a one-shot tool finished (an opening placed, an item placed): the editor goes back to select
  onOpen: id => {},         // double click/tap on an object (the editor focuses the inspector)
});
view.setTool('select' | 'pan' | 'wall' | 'room' | 'opening' | 'item' | 'measure', options)
  // room: { mode: 'rect' | 'poly', type: 'living' } · opening: { type: 'door' } · item: { kind: 'sofa' }
view.tool                   // the current tool name
view.setSnap(on); view.snap // grid (10 cm), wall ends, 15° angles; Shift while dragging = free
view.zoomToFit(); view.zoomBy(factor); view.zoomPercent
view.resize()
view.exportSvg({ labels, dimensions }) // a clean SVG (no handles, no grid) as a string
view.exportPng(scale)                  // Promise<Blob>
view.destroy()
```

It draws (bottom to top): the underlay picture, the grid, the rooms (tint per type, name and area at `labelPoint`), the walls (dark, thick lines; joints
look clean at corners), the openings (a gap in the wall, a door leaf with its swing arc, a window as a thin double line), the furniture (`symbols2d.js`),
the dimensions of the walls, the selection with its handles, the tool's preview. Wall drawing chains (click, click, … double click / Esc / click on the
start closes), snaps to ends and angles, shows the length while drawing; typing a number while drawing sets the exact length. Openings slide along their
wall. Items move, rotate (handle, R key = 90°), resize (handles). Delete/Backspace removes, arrow keys nudge (Shift = 10×), Ctrl/Cmd+D duplicates.
Pinch and two-finger pan on touch, wheel zoom at the pointer, space + drag pans. Items dragged from the catalog (`dataTransfer` type
`application/x-matroom-item` = kind) are dropped at the pointer.

## `view3d.js`

```js
import { createView3d } from './view3d.js';
const view = await createView3d(host, store, { readonly, onSelect: id => {}, onStatus: text => {} });
view.setMode('orbit' | 'walk' | 'top')  // orbit: the dollhouse around the plan; walk: eye height 160 cm, WASD/arrows + drag to look, a joystick on touch; top: from above
view.setSun(hour)                        // 6 … 20: the direction and colour of the sunlight
view.setCutaway(on)                      // walls lowered to 100 cm for a look into the rooms from above
view.resetCamera(); view.focusSelection()
view.activate(on)                        // render only while the 3D stage is visible
view.snapshot({ width, height })         // Promise<Blob> PNG, rendered once at that size (antialiased, shadows)
view.destroy()
```

It rebuilds from `store.plan` on `plan` events (debounced), follows `preview` throttled, and outlines the selection. Clicking an item, a wall or a floor in 3D calls
`onSelect(id, { side })` (a floor selects its room; `side` is the face of a wall that was hit, `n` or `o`, for the wall finish in the inspector). Everything is made from code: walls split around their openings (frames, glass, door leaves), floors per room with a procedural texture
per flooring, the furniture of `furniture3d.js`, soft light with shadows, an environment for reflections. three.js 0.187 lives in `wwwroot/lib/three`
(`three.module.js`, `three.core.js` and the add-ons in `lib/three/addons/`, their `from 'three'` rewritten to `/lib/three/three.module.js`).
