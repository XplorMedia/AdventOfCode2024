/**
 * Every length in this app is stored as inches, as a number, everywhere.
 * Feet/inches only exist at the edges: parsed on input, formatted on display.
 *
 * Coordinate system for a unit, looking straight down at the floor:
 *
 *      x  0 ────────────► unit.width      (left wall → right wall)
 *   y  0  ┌──────────────┐
 *      │  │   back wall  │
 *      │  │              │
 *      ▼  │   roll-up    │
 *  unit.depth └─door ────┘                (back wall → door)
 *
 * z is height off the floor, 0 at the concrete.
 * A container occupies [x, x+fw] x [y, y+fd] x [z, z+height].
 */

/** Ownership is stubbed now and real once there's a server. Single-user builds
 *  write OWNER_LOCAL everywhere; the multi-user migration backfills real ids. */
export const OWNER_LOCAL = 'local'

export interface StorageUnit {
  id: string
  ownerId: string
  name: string
  /** Left-to-right, inches. */
  width: number
  /** Back-to-door, inches. */
  depth: number
  /** Floor-to-ceiling, inches. */
  height: number
  facility?: string
  notes?: string
}

/** A reusable box/bin size. Placing one stamps out a Container. */
export interface ContainerType {
  id: string
  ownerId: string
  name: string
  width: number
  depth: number
  height: number
  color: string
  /** Built-in presets can't be deleted, only copied. */
  builtIn?: boolean
}

export type Rotation = 0 | 90

/** A physical box sitting in a unit at a real coordinate. */
export interface Container {
  id: string
  ownerId: string
  unitId: string
  typeId: string
  /** Overrides the type's name on the floor plan, e.g. "Xmas decorations". */
  label?: string
  x: number
  y: number
  /** Base elevation. 0 = on the floor, 18 = stacked on an 18" box. */
  z: number
  rotation: Rotation
  /** Per-instance size overrides, for the one weird box that isn't a preset. */
  width?: number
  depth?: number
  height?: number
  notes?: string
}

export interface Item {
  id: string
  ownerId: string
  unitId: string
  /** null = loose in the unit, not in any box. */
  containerId: string | null
  name: string
  quantity: number
  tags: string[]
  notes?: string
}

export interface Database {
  version: number
  units: StorageUnit[]
  containerTypes: ContainerType[]
  containers: Container[]
  items: Item[]
}

/** Axis-aligned footprint of a container, already rotated. */
export interface Footprint {
  x: number
  y: number
  w: number
  d: number
}

export interface Box3 extends Footprint {
  z: number
  h: number
}

/** A container reduced to just what the geometry and renderer need. */
export interface PlacedBox {
  id: string
  box: Box3
}
