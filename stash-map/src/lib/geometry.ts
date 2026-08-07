import type { Box3, Container, ContainerType, Footprint, PlacedBox, StorageUnit } from '../types'

/** Everything snaps to a half inch. */
export const GRID = 0.5

/** Floating point sneaks in through pointer math, so compare with a tolerance
 *  well under one grid step. Two boxes flush against each other must not read
 *  as overlapping. */
export const EPS = 1e-6

export function snap(value: number): number {
  return Math.round(value / GRID) * GRID
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** The container's own dimensions, preferring per-instance overrides. */
export function dimensionsOf(
  container: Container,
  type: ContainerType | undefined,
): { width: number; depth: number; height: number } {
  return {
    width: container.width ?? type?.width ?? 12,
    depth: container.depth ?? type?.depth ?? 12,
    height: container.height ?? type?.height ?? 12,
  }
}

/** Footprint after rotation. At 90 degrees the width and depth trade places. */
export function footprintOf(container: Container, type: ContainerType | undefined): Footprint {
  const { width, depth } = dimensionsOf(container, type)
  const swapped = container.rotation === 90
  return {
    x: container.x,
    y: container.y,
    w: swapped ? depth : width,
    d: swapped ? width : depth,
  }
}

export function boxOf(container: Container, type: ContainerType | undefined): Box3 {
  const { height } = dimensionsOf(container, type)
  return { ...footprintOf(container, type), z: container.z, h: height }
}

/** True when the two footprints share any area. Edge-to-edge contact is not
 *  an overlap - boxes are meant to sit flush against each other. */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  return (
    a.x < b.x + b.w - EPS &&
    b.x < a.x + a.w - EPS &&
    a.y < b.y + b.d - EPS &&
    b.y < a.y + a.d - EPS
  )
}

/** True when the two height ranges share any span. Stacking one box exactly on
 *  top of another is contact, not collision. */
export function heightsOverlap(a: Box3, b: Box3): boolean {
  return a.z < b.z + b.h - EPS && b.z < a.z + a.h - EPS
}

export function boxesCollide(a: Box3, b: Box3): boolean {
  return footprintsOverlap(a, b) && heightsOverlap(a, b)
}

export interface FitProblem {
  kind: 'out-of-bounds' | 'too-tall' | 'collision'
  message: string
  /** Ids of containers this one runs into, for 'collision'. */
  withIds?: string[]
}

/**
 * Check a proposed placement against the unit walls, the ceiling, and every
 * other box already in the unit. Returns every problem found, so the UI can
 * report "sticks out the door AND lands on the bike" in one pass.
 */
export function checkFit(
  candidate: Box3,
  candidateId: string,
  unit: StorageUnit,
  others: PlacedBox[],
): FitProblem[] {
  const problems: FitProblem[] = []

  const outside =
    candidate.x < -EPS ||
    candidate.y < -EPS ||
    candidate.x + candidate.w > unit.width + EPS ||
    candidate.y + candidate.d > unit.depth + EPS
  if (outside) {
    problems.push({ kind: 'out-of-bounds', message: 'Sticks outside the unit walls' })
  }

  if (candidate.z < -EPS || candidate.z + candidate.h > unit.height + EPS) {
    problems.push({ kind: 'too-tall', message: 'Taller than the unit ceiling' })
  }

  const hits = others.filter((o) => o.id !== candidateId && boxesCollide(candidate, o.box))
  if (hits.length > 0) {
    problems.push({
      kind: 'collision',
      message: `Overlaps ${hits.length} other box${hits.length === 1 ? '' : 'es'}`,
      withIds: hits.map((h) => h.id),
    })
  }

  return problems
}

/**
 * Highest surface in this footprint's column - what a box dropped from above
 * would land on. Used to auto-stack instead of making people type z by hand.
 *
 * Note this deliberately ignores z: it reports the top of the whole pile, not
 * the surface nearest some height. It is therefore NOT a support test - a box
 * partway up a stack has boxes above it, so its resting height is higher than
 * its own base. Use `isSupported` for that.
 */
export function restingHeight(footprint: Footprint, others: PlacedBox[], ignoreId?: string): number {
  let top = 0
  for (const other of others) {
    if (other.id === ignoreId) continue
    if (!footprintsOverlap(footprint, other.box)) continue
    top = Math.max(top, other.box.z + other.box.h)
  }
  return snap(top)
}

/**
 * True when something directly under this box tops out exactly at its base -
 * i.e. it is resting on the floor or on another box rather than hanging in air.
 *
 * Only boxes below matter. Anything stacked on top of this one shares its
 * footprint but says nothing about what holds it up.
 */
export function isSupported(box: Box3, id: string, others: PlacedBox[]): boolean {
  if (box.z <= EPS) return true
  return others.some(
    (other) =>
      other.id !== id &&
      footprintsOverlap(box, other.box) &&
      Math.abs(other.box.z + other.box.h - box.z) < EPS,
  )
}

/**
 * First spot a new box fits, sweeping back-to-front then left-to-right so boxes
 * fill in from the back wall the way you'd actually load a unit.
 *
 * Open floor always wins: only once nothing is left at ground level does this
 * start stacking, because a box you can reach beats a box you have to unbury.
 */
export function findFreeSpot(
  unit: StorageUnit,
  size: { width: number; depth: number; height: number },
  others: PlacedBox[],
  step = 6,
): { x: number; y: number; z: number } {
  const { width: w, depth: d, height: h } = size

  for (const allowStacking of [false, true]) {
    for (let y = 0; y + d <= unit.depth + EPS; y += step) {
      for (let x = 0; x + w <= unit.width + EPS; x += step) {
        const footprint: Footprint = { x, y, w, d }
        const z = allowStacking ? restingHeight(footprint, others) : 0
        if (z + h > unit.height + EPS) continue
        const candidate: Box3 = { ...footprint, z, h }
        if (others.every((o) => !boxesCollide(candidate, o.box))) {
          return { x: snap(x), y: snap(y), z }
        }
      }
    }
  }

  return { x: 0, y: 0, z: 0 }
}

/** Cubic feet, for the "how full is this unit" readout. */
export function volumeCubicFeet(box: { w: number; d: number; h: number }): number {
  return (box.w * box.d * box.h) / 1728
}

/** Fraction of the unit floor covered by boxes resting on it (z === 0). */
export function floorUsage(unit: StorageUnit, boxes: Box3[]): number {
  const floorArea = unit.width * unit.depth
  if (floorArea <= 0) return 0
  const covered = boxes.filter((b) => b.z < EPS).reduce((sum, b) => sum + b.w * b.d, 0)
  return clamp(covered / floorArea, 0, 1)
}
