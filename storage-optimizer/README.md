# Storage Optimizer

An inventory system for storage units. Lay out your unit to scale, place your
actual boxes and bins at real coordinates, record what's in each one, then search
for an item and get told exactly where to walk.

Built as a single-user local app first; the data model is already shaped for
multi-user (see [Going multi-user](#going-multi-user)).

## Running it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # geometry, measurement and search unit tests
npm run build    # typecheck + production build into dist/
```

No backend, no accounts, no network calls. Everything lives in the browser's
localStorage, so **use the Backup tab** — clearing site data wipes your inventory.

## What it does

**Custom unit dimensions.** Width, depth, and ceiling height are all editable, in
feet or inches. Common rented sizes (5×5 through 10×30) are one-click presets.
Multiple units per account.

**Custom box sizes.** Ten real-world presets ship built in (moving boxes, totes,
wardrobe boxes, banker's boxes), and you can add your own with a name, exact
dimensions, and a color. Individual boxes can also override their preset's size
for the one weird item that isn't a standard shape.

**True-coordinate placement on a half-inch grid.** Boxes are dragged around a
to-scale top-down floor plan and snap to 0.5". Positions are stored as real
inch offsets from the back-left corner, not as zones or rough labels.

**Stacking, in 3D.** Every box has a base elevation (`z`). Drop a box on top of
another and it automatically rests at that box's top surface; anything that would
poke through the ceiling is refused. The default map is an isometric view that
draws boxes at their real height, so a stack reads as a stack — see
[The Z axis](#the-z-axis) for how it stays usable.

**Item inventory.** Each box holds items with quantity, tags and notes. Items can
also sit loose in a unit before you've boxed them.

**Search that answers "where is it".** Type an item name or tag and get back the
unit, the box, a plain-language zone ("back left, near the door"), the exact
distance from each wall, and how high it's stacked — see [Finding
things](#finding-things).

### Keyboard

| Key | Action |
| --- | --- |
| drag | Move a box (snaps to ½") |
| click same spot again | Select the box behind this one (3D view) |
| `←` `↑` `→` `↓` | Nudge ½" |
| `shift` + arrows | Nudge 6" |
| `R` | Rotate 90° |
| `Delete` | Remove the box from the unit |
| `Esc` | Deselect |

## Finding things

Search runs across every item in every unit as you type, and **the boxes holding
a match light up on the map** while everything else dims back. If the drill and
the socket set are in different boxes, you see both at once.

**Typos are forgiven.** Matching runs in tiers — whole-field, exact word, prefix,
substring, then typo tolerance — and the fuzzy tier scores well below any literal
match, so a correctly typed query is never polluted by near-misses. Results that
only survived on typo tolerance are marked `≈`.

The edit budget scales with query length: none under 3 characters, one edit up to
5, two beyond that. A two-letter query still prefix-matches (`bi` → Bike), it
just gets no typo budget — one edit on two letters matches half the inventory.

| You type | You get |
| --- | --- |
| `drll`, `skilet`, `chrismas` | the drill, the skillet, the Christmas tote |
| `dinnerplates` | Dinner plates — a dropped space is one edit on the whole field |
| `bi` | Bike, by prefix |
| `bk` | nothing — too short to spend an edit on |
| `xmas` | nothing — that's a synonym, not a typo |

Typo tolerance applies to item names, tags and box labels. Notes, box sizes and
unit names match literally only; fuzzing free text is where false positives come
from.

**Multi-word queries narrow first, then widen.** Every word must match, so adding
words is how you home in. Only if that finds nothing does it fall back to items
matching *any* word, ranked by how many they hit — so `drill saw` returns both
tools rather than nothing, flagged as a partial match.

Results are grouped by unit, strongest unit first, so "Unit B has 2 matches" is
visible without changing what's on screen. The map only switches units when you
click a result.

## The Z axis

Height is where a top-down floor plan stops being enough: stack two boxes and the
lower one vanishes underneath the upper one. The map is isometric by default so
stacks are visible, and that buys a different problem — a 4' wardrobe box hides
whatever sits behind it. Four things keep it workable:

- **Click the same spot again** to step to the next box back. Moving the pointer
  elsewhere resets to the front-most box, so ordinary clicking stays predictable.
  This is what makes a box you can't see reachable at all.
- **The selection x-rays whatever is in front of it.** Boxes painted after the
  selected one that cover a real share of it fade out. The threshold matters: a
  bare bounding-box touch would dim boxes across the unit that aren't in the way.
- **A raised box casts a floor shadow** with drop lines from its base corners, so
  you can see where it sits over the floor plan and how high it is.
- **The stack column** in the inspector lists every box sharing that footprint,
  bottom to top, and selects any of them — no clicking through the map at all.

There's a **Top** toggle on the map for the flat view. It's the better tool for
precise placement, because nothing can hide behind anything else.

Depth ordering is a real topological sort over "is this box behind that one",
not an `x + y + z` heuristic — that heuristic breaks the moment a small box rests
on a large one, since they share an origin. Ordering constraints only apply to
pairs that actually overlap on screen; constraining the rest is what introduces
cycles, because two boxes offset diagonally each read as behind the other.

What's deliberately **not** modelled: weight, load-bearing, and settling. A box
resting on one you then move or delete stays where it is (the map flags it as
unsupported). This is an inventory tool, not a physics engine.

## Stress-test scene

The Backup tab has a **Load stress-test scene** button: a packed 9' × 6' unit
with a 9' ceiling, fourteen boxes and 24 items. Small floor, high ceiling — the
only way everything fits is to stack, which is the point.

It exercises what's hard to eyeball: a three-high stack, boxes flush against each
other (which must not read as collisions), 4' wardrobe boxes hiding shorter boxes
behind them, and a box hard against the door. `src/data/demo.test.ts` asserts
every placement is legal using the same `checkFit` the drag handler runs, so the
scene is a fixture rather than a decoration.

## Coordinate system

Every length is stored as **inches, as a number**, everywhere in the app. Feet
only exist at the edges — parsed on input, formatted on display
(`src/lib/measure.ts`). Inputs accept `30`, `30in`, `30"`, `2'6"`, `2ft 6in`,
`2.5'`, and `18 1/2`.

Looking straight down at the floor:

```
   x  0 ────────────► unit.width      left wall → right wall
y  0   ┌──────────────┐
   │   │   back wall  │
   │   │              │
   ▼   │   roll-up    │
unit.depth └── door ──┘                back wall → door
```

`z` is height off the floor, `0` at the concrete. A box occupies
`[x, x+w] × [y, y+d] × [z, z+h]`, where `w`/`d` account for rotation.

Two rules the geometry enforces (`src/lib/geometry.ts`):

- **Flush is not overlapping.** Boxes pushed edge-to-edge against each other, or
  stacked exactly on top of one another, are legal. Comparisons use an epsilon
  well under one grid step so pointer-math float drift never reads as a collision.
- **Open floor beats stacking.** A newly added box fills in from the back wall
  and only starts stacking once there's no ground-level room left — a box you can
  reach beats a box you have to unbury.

## Layout

```
src/
  types.ts               Data model; the coordinate system is documented here
  lib/
    geometry.ts          Snapping, rotation, collision, stacking, capacity
    fuzzy.ts             Bounded edit distance for typo-tolerant search
    iso.ts               Isometric projection, cuboid faces, depth sort, shading
    measure.ts           Feet/inches parsing and formatting
    search.ts            Ranked item search, grouping, map-highlight ids
    text.ts              Shrink-to-fit labels for both maps
    id.ts
  data/
    store.ts             App state + actions (useSyncExternalStore)
    persistence.ts       StorageAdapter interface + localStorage implementation
    presets.ts           Built-in box sizes, starter unit, color palette
  components/
    IsoPlan.tsx          Isometric map: cuboids, dragging, occlusion handling
    FloorPlan.tsx        Flat top-down map, dragging and snapping
    Inspector.tsx        Selected box: stack column, position, size, contents
    Palette.tsx          Capacity readout + add-a-box list
    SearchPanel.tsx      Search results with locations
    InventoryTab.tsx     Everything in the unit, grouped by box
    SizesTab.tsx         Manage box/bin sizes
    UnitsTab.tsx         Manage storage units
    DataTab.tsx          Backup, restore, erase
    LengthInput.tsx      Shared feet/inches text field
```

Tests cover the parts where being wrong is silent: grid snapping, rotation,
collision and stacking rules, wall/ceiling fit, the placement heuristic, length
parsing round-trips, search ranking, and the isometric projection — round-trips,
face visibility, depth ordering, and the diagonal case that cycles a naive sort.

## Going multi-user

The single-user build is deliberately shaped so this isn't a rewrite:

- Every record already carries an `ownerId`, currently the constant
  `OWNER_LOCAL`. A migration backfills real user ids.
- All persistence goes through the `StorageAdapter` interface in
  `src/data/persistence.ts` (`load` / `save` / `clear`). Swapping localStorage
  for an API client is one implementation and a `setAdapter()` call — no
  component changes.
- The database carries a `version` field and loads through `migrate()`, so
  schema changes have a place to live.

What still has to be built: auth, a server with per-owner scoping, conflict
handling for two people editing the same unit, and moving `save()` from
write-through to something debounced and offline-tolerant.

## Known limits

- Moving a box out from under a stack leaves the boxes above it floating. The map
  flags this rather than simulating the collapse.
- Shrinking a unit can leave existing boxes outside the new walls; they stay put
  and render past the edge until you move them.
- The isometric view is a fixed camera — no rotating to see the other two walls.
  A box tucked behind a tall one is reachable by click-cycling, but you can't
  simply look at it from another angle. Switch to Top instead.
- localStorage only, so inventory is per-browser until there's a backend.
