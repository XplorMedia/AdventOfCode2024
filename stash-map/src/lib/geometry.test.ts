import { describe, expect, it } from 'vitest'
import type { Box3, Container, ContainerType, StorageUnit } from '../types'
import { OWNER_LOCAL } from '../types'
import {
  boxesCollide,
  checkFit,
  findFreeSpot,
  floorUsage,
  footprintOf,
  footprintsOverlap,
  heightsOverlap,
  isSupported,
  restingHeight,
  snap,
  volumeCubicFeet,
} from './geometry'

const unit: StorageUnit = {
  id: 'u1',
  ownerId: OWNER_LOCAL,
  name: "10x10",
  width: 120,
  depth: 120,
  height: 96,
}

const type: ContainerType = {
  id: 't1',
  ownerId: OWNER_LOCAL,
  name: 'Medium',
  width: 18,
  depth: 12,
  height: 16,
  color: '#fff',
}

function container(patch: Partial<Container> = {}): Container {
  return {
    id: 'c1',
    ownerId: OWNER_LOCAL,
    unitId: 'u1',
    typeId: 't1',
    x: 0,
    y: 0,
    z: 0,
    rotation: 0,
    ...patch,
  }
}

function box(x: number, y: number, w: number, d: number, z = 0, h = 12): Box3 {
  return { x, y, w, d, z, h }
}

describe('snap', () => {
  it('snaps to the nearest half inch', () => {
    expect(snap(3.24)).toBe(3)
    expect(snap(3.26)).toBe(3.5)
    expect(snap(3.74)).toBe(3.5)
    expect(snap(3.76)).toBe(4)
  })

  it('leaves exact half-inch values alone', () => {
    expect(snap(12.5)).toBe(12.5)
    expect(snap(0)).toBe(0)
  })

  it('handles negatives symmetrically', () => {
    expect(snap(-3.26)).toBe(-3.5)
  })
})

describe('footprintOf', () => {
  it('uses the type dimensions when unrotated', () => {
    expect(footprintOf(container(), type)).toEqual({ x: 0, y: 0, w: 18, d: 12 })
  })

  it('swaps width and depth at 90 degrees', () => {
    expect(footprintOf(container({ rotation: 90 }), type)).toEqual({ x: 0, y: 0, w: 12, d: 18 })
  })

  it('prefers per-container overrides over the type', () => {
    expect(footprintOf(container({ width: 30, depth: 20 }), type)).toEqual({
      x: 0,
      y: 0,
      w: 30,
      d: 20,
    })
  })
})

describe('footprintsOverlap', () => {
  it('detects a real overlap', () => {
    expect(footprintsOverlap(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(true)
  })

  it('treats flush edges as not overlapping', () => {
    expect(footprintsOverlap(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(false)
    expect(footprintsOverlap(box(0, 0, 10, 10), box(0, 10, 10, 10))).toBe(false)
  })

  it('ignores boxes that miss entirely', () => {
    expect(footprintsOverlap(box(0, 0, 10, 10), box(40, 40, 10, 10))).toBe(false)
  })
})

describe('heightsOverlap', () => {
  it('is false for a box resting exactly on another', () => {
    expect(heightsOverlap(box(0, 0, 10, 10, 0, 12), box(0, 0, 10, 10, 12, 12))).toBe(false)
  })

  it('is true when the height ranges interleave', () => {
    expect(heightsOverlap(box(0, 0, 10, 10, 0, 12), box(0, 0, 10, 10, 6, 12))).toBe(true)
  })
})

describe('boxesCollide', () => {
  it('allows stacking directly on top', () => {
    expect(boxesCollide(box(0, 0, 10, 10, 0, 12), box(0, 0, 10, 10, 12, 12))).toBe(false)
  })

  it('flags a box shoved into occupied floor space', () => {
    expect(boxesCollide(box(0, 0, 10, 10), box(4, 4, 10, 10))).toBe(true)
  })

  it('allows the same footprint at a non-overlapping height', () => {
    expect(boxesCollide(box(0, 0, 10, 10, 0, 12), box(0, 0, 10, 10, 30, 12))).toBe(false)
  })
})

describe('checkFit', () => {
  const others = [{ id: 'other', box: box(60, 60, 24, 24, 0, 20) }]

  it('passes for a legal placement', () => {
    expect(checkFit(box(0, 0, 18, 12, 0, 16), 'c1', unit, others)).toEqual([])
  })

  it('rejects a box hanging out past the walls', () => {
    const problems = checkFit(box(110, 0, 18, 12, 0, 16), 'c1', unit, others)
    expect(problems.map((p) => p.kind)).toContain('out-of-bounds')
  })

  it('rejects a box taller than the ceiling', () => {
    const problems = checkFit(box(0, 0, 18, 12, 90, 16), 'c1', unit, others)
    expect(problems.map((p) => p.kind)).toContain('too-tall')
  })

  it('reports which boxes it collides with', () => {
    const problems = checkFit(box(60, 60, 18, 12, 0, 16), 'c1', unit, others)
    const collision = problems.find((p) => p.kind === 'collision')
    expect(collision?.withIds).toEqual(['other'])
  })

  it('never collides a box with itself', () => {
    const self = [{ id: 'c1', box: box(0, 0, 18, 12, 0, 16) }]
    expect(checkFit(box(0, 0, 18, 12, 0, 16), 'c1', unit, self)).toEqual([])
  })

  it('allows a box flush against the far walls', () => {
    expect(checkFit(box(102, 108, 18, 12, 0, 16), 'c1', unit, [])).toEqual([])
  })
})

describe('restingHeight', () => {
  const others = [
    { id: 'a', box: box(0, 0, 24, 24, 0, 18) },
    { id: 'b', box: box(0, 0, 24, 24, 18, 12) },
  ]

  it('returns 0 over empty floor', () => {
    expect(restingHeight({ x: 90, y: 90, w: 10, d: 10 }, others)).toBe(0)
  })

  it('returns the top of the tallest stack underneath', () => {
    expect(restingHeight({ x: 0, y: 0, w: 10, d: 10 }, others)).toBe(30)
  })

  it('ignores the box being moved', () => {
    expect(restingHeight({ x: 0, y: 0, w: 10, d: 10 }, others, 'b')).toBe(18)
  })
})

describe('findFreeSpot', () => {
  it('fills from the back-left corner in an empty unit', () => {
    expect(findFreeSpot(unit, type, [])).toEqual({ x: 0, y: 0, z: 0 })
  })

  it('skips past an occupied corner', () => {
    const others = [{ id: 'a', box: box(0, 0, 120, 12, 0, 96) }]
    const spot = findFreeSpot(unit, type, others)
    expect(spot.y).toBeGreaterThanOrEqual(12)
  })

  it('prefers open floor beside an existing box over stacking on it', () => {
    const others = [{ id: 'a', box: box(0, 0, 18, 12, 0, 16) }]
    const spot = findFreeSpot(unit, type, others)
    expect(spot.z).toBe(0)
  })

  it('places a run of boxes side by side rather than in one tower', () => {
    const placed: Array<{ id: string; box: Box3 }> = []
    for (let i = 0; i < 4; i += 1) {
      const spot = findFreeSpot(unit, type, placed)
      placed.push({
        id: `b${i}`,
        box: { x: spot.x, y: spot.y, w: type.width, d: type.depth, z: spot.z, h: type.height },
      })
    }
    expect(placed.every((p) => p.box.z === 0)).toBe(true)
    expect(new Set(placed.map((p) => `${p.box.x},${p.box.y}`)).size).toBe(4)
  })

  it('stacks only once the floor is full', () => {
    const others = [{ id: 'a', box: box(0, 0, 120, 120, 0, 12) }]
    expect(findFreeSpot(unit, type, others).z).toBe(12)
  })
})

describe('volume and usage', () => {
  it('converts cubic inches to cubic feet', () => {
    expect(volumeCubicFeet({ w: 12, d: 12, h: 12 })).toBe(1)
  })

  it('counts only floor-level boxes toward floor coverage', () => {
    const boxes = [box(0, 0, 60, 120, 0, 12), box(0, 0, 60, 120, 12, 12)]
    expect(floorUsage(unit, boxes)).toBeCloseTo(0.5)
  })
})

describe('isSupported', () => {
  const onFloor = { id: 'floor', box: box(0, 0, 24, 24, 0, 18) }
  const middle = { id: 'middle', box: box(0, 0, 24, 24, 18, 12) }
  const top = { id: 'top', box: box(0, 0, 24, 24, 30, 12) }
  const stack = [onFloor, middle, top]

  it('treats anything on the floor as supported', () => {
    expect(isSupported(onFloor.box, 'floor', stack)).toBe(true)
  })

  it('supports a box resting exactly on another', () => {
    expect(isSupported(top.box, 'top', stack)).toBe(true)
  })

  it('supports a box partway up a stack, despite the boxes above it', () => {
    // restingHeight reports the top of the whole pile, so comparing against it
    // would call every mid-stack box unsupported.
    expect(restingHeight(middle.box, [onFloor, top])).toBe(42)
    expect(isSupported(middle.box, 'middle', stack)).toBe(true)
  })

  it('flags a box hanging in mid-air', () => {
    const floating = box(0, 0, 24, 24, 60, 12)
    expect(isSupported(floating, 'floating', stack)).toBe(false)
  })

  it('flags a box left behind when its support moves away', () => {
    const orphan = box(0, 0, 24, 24, 18, 12)
    expect(isSupported(orphan, 'orphan', [{ id: 'elsewhere', box: box(80, 80, 24, 24, 0, 18) }])).toBe(false)
  })

  it('accepts support from two boxes of equal height side by side', () => {
    const left = { id: 'l', box: box(0, 0, 12, 24, 0, 18) }
    const right = { id: 'r', box: box(12, 0, 12, 24, 0, 18) }
    const bridging = box(0, 0, 24, 24, 18, 12)
    expect(isSupported(bridging, 'bridge', [left, right])).toBe(true)
  })
})
