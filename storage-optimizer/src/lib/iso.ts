import type { Box3, PlacedBox } from '../types'
import { EPS } from './geometry'

/**
 * True isometric projection. Both floor axes tilt 30° from horizontal, and the
 * vertical axis stays vertical - so z maps to screen units one-for-one and a 24"
 * box is literally 24 units tall on screen.
 *
 * The camera sits over the +x/+y/+z corner, which in unit terms means you're
 * standing at the open door looking in over the right-hand wall. The two far
 * walls (x = 0 and y = 0) are the ones drawn, so nothing blocks the view in.
 */
export const COS30 = Math.cos(Math.PI / 6)
export const SIN30 = 0.5

export interface Point2 {
  sx: number
  sy: number
}

export function project(x: number, y: number, z: number): Point2 {
  return { sx: (x - y) * COS30, sy: (x + y) * SIN30 - z }
}

/**
 * Map a screen point back onto the horizontal plane at height `z`. Projection
 * throws away a dimension, so the plane has to be supplied - dragging always
 * unprojects onto the floor (z = 0) and lets the grab offset absorb the rest.
 */
export function unproject(sx: number, sy: number, z: number): { x: number; y: number } {
  const diff = sx / COS30 // x - y
  const sum = (sy + z) / SIN30 // x + y
  return { x: (sum + diff) / 2, y: (sum - diff) / 2 }
}

export function polygon(points: Point2[]): string {
  return points.map((p) => `${p.sx.toFixed(3)},${p.sy.toFixed(3)}`).join(' ')
}

export interface Face {
  key: 'top' | 'right' | 'front'
  points: Point2[]
  shade: number
}

/**
 * The three faces of a cuboid the camera can actually see. The hidden three
 * (bottom, x = 0 side, y = 0 side) are never emitted.
 */
export function cuboidFaces(b: Box3): Face[] {
  const { x, y, w, d, z, h } = b
  const top = z + h
  const p = project

  return [
    {
      key: 'top',
      shade: 1,
      points: [p(x, y, top), p(x + w, y, top), p(x + w, y + d, top), p(x, y + d, top)],
    },
    {
      key: 'right',
      shade: 0.72,
      points: [p(x + w, y, top), p(x + w, y + d, top), p(x + w, y + d, z), p(x + w, y, z)],
    },
    {
      key: 'front',
      shade: 0.52,
      points: [p(x, y + d, top), p(x + w, y + d, top), p(x + w, y + d, z), p(x, y + d, z)],
    },
  ]
}

/** Footprint outline projected onto the floor - the "shadow" under a raised box. */
export function footprintPolygon(b: Box3, atZ = 0): string {
  const { x, y, w, d } = b
  return polygon([
    project(x, y, atZ),
    project(x + w, y, atZ),
    project(x + w, y + d, atZ),
    project(x, y + d, atZ),
  ])
}

/** Screen-space bounding rectangle of a projected box, for overlap tests. */
export function screenBounds(b: Box3): { minX: number; maxX: number; minY: number; maxY: number } {
  const { x, y, w, d, z, h } = b
  const corners = [
    project(x, y, z),
    project(x + w, y, z),
    project(x, y + d, z),
    project(x + w, y + d, z),
    project(x, y, z + h),
    project(x + w, y, z + h),
    project(x, y + d, z + h),
    project(x + w, y + d, z + h),
  ]
  return {
    minX: Math.min(...corners.map((c) => c.sx)),
    maxX: Math.max(...corners.map((c) => c.sx)),
    minY: Math.min(...corners.map((c) => c.sy)),
    maxY: Math.max(...corners.map((c) => c.sy)),
  }
}

export function screenBoundsOverlap(a: Box3, b: Box3): boolean {
  const ba = screenBounds(a)
  const bb = screenBounds(b)
  return ba.minX < bb.maxX && bb.minX < ba.maxX && ba.minY < bb.maxY && bb.minY < ba.maxY
}

/**
 * How much of `reference`'s screen rectangle `other` covers, 0 to 1.
 *
 * These are axis-aligned rectangles around projected silhouettes, so they run
 * generous - a tall box's rectangle clips distant neighbours it doesn't really
 * cover. Callers that act on the result (fading boxes in front of a selection)
 * should require a meaningful fraction rather than any contact at all.
 */
export function screenCoverage(reference: Box3, other: Box3): number {
  const a = screenBounds(reference)
  const b = screenBounds(other)
  const width = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const height = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  if (width <= 0 || height <= 0) return 0
  const area = (a.maxX - a.minX) * (a.maxY - a.minY)
  return area > 0 ? (width * height) / area : 0
}

/**
 * True when `a` lies entirely on the far side of `b` along some axis - the
 * camera's axes all point at +x/+y/+z, so being lower on any of them is "behind".
 *
 * On its own this is NOT a partial order. Two boxes offset diagonally (one
 * further along x, the other further along y) each test as behind the other.
 * That pair doesn't overlap on screen at all, so `depthSort` only consults this
 * for pairs that actually share screen space, where the contradiction can't
 * arise.
 */
export function isBehind(a: Box3, b: Box3): boolean {
  return a.x + a.w <= b.x + EPS || a.y + a.d <= b.y + EPS || a.z + a.h <= b.z + EPS
}

/**
 * Painter's-algorithm ordering: farthest first. A plain `x + y + z` sort gets
 * this wrong whenever a large box and a small one share a screen region (a box
 * resting on a pallet has the same origin as the pallet), so this is a real
 * topological sort over the "is behind" relation.
 *
 * Only screen-overlapping pairs get an ordering constraint - boxes that can't
 * hide each other don't need one, and constraining them is what would introduce
 * cycles. Ambiguous pairs and any leftover ties fall back to camera distance,
 * which keeps the order stable between renders.
 */
export function depthSort<T extends PlacedBox>(boxes: T[]): T[] {
  const n = boxes.length
  if (n < 2) return [...boxes]

  const indegree = new Array<number>(n).fill(0)
  const edges: number[][] = Array.from({ length: n }, () => [])

  const link = (from: number, to: number) => {
    edges[from].push(to)
    indegree[to] += 1
  }

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const a = boxes[i].box
      const b = boxes[j].box
      if (!screenBoundsOverlap(a, b)) continue

      const aBehind = isBehind(a, b)
      const bBehind = isBehind(b, a)
      if (aBehind && !bBehind) link(i, j)
      else if (bBehind && !aBehind) link(j, i)
      // Genuinely ambiguous: leave it to the distance tie-break below.
    }
  }

  const distance = (b: Box3) => b.x + b.y + b.z
  const emitted = new Array<boolean>(n).fill(false)
  const order: T[] = []

  for (let step = 0; step < n; step += 1) {
    let pick = -1
    for (let i = 0; i < n; i += 1) {
      if (emitted[i] || indegree[i] > 0) continue
      if (pick === -1 || distance(boxes[i].box) < distance(boxes[pick].box)) pick = i
    }

    // Defensive: a cycle shouldn't be reachable for non-intersecting boxes, but
    // a corrupt import could produce one. Fall back to the nearest remaining.
    if (pick === -1) {
      for (let i = 0; i < n; i += 1) {
        if (emitted[i]) continue
        if (pick === -1 || distance(boxes[i].box) < distance(boxes[pick].box)) pick = i
      }
    }

    emitted[pick] = true
    order.push(boxes[pick])
    for (const next of edges[pick]) indegree[next] -= 1
  }

  return order
}

/** Multiply a #rrggbb colour by a brightness factor, for face shading. */
export function shadeColor(hex: string, factor: number): string {
  const normalized = hex.replace('#', '')
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((c) => c + c)
          .join('')
      : normalized
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value)) return hex

  const channel = (shift: number) =>
    Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)))

  return `#${[channel(16), channel(8), channel(0)]
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}
