import { describe, expect, it } from 'vitest'
import type { Box3, PlacedBox } from '../types'
import {
  cuboidFaces,
  depthSort,
  isBehind,
  project,
  screenBoundsOverlap,
  screenCoverage,
  shadeColor,
  unproject,
} from './iso'

function box(x: number, y: number, w: number, d: number, z = 0, h = 12): Box3 {
  return { x, y, w, d, z, h }
}

describe('project / unproject', () => {
  it('puts the unit origin at the screen origin', () => {
    expect(project(0, 0, 0)).toEqual({ sx: 0, sy: 0 })
  })

  it('maps height straight up, one screen unit per inch', () => {
    const floor = project(30, 30, 0)
    const raised = project(30, 30, 24)
    expect(raised.sx).toBeCloseTo(floor.sx)
    expect(floor.sy - raised.sy).toBeCloseTo(24)
  })

  it('sends +x right-and-down and +y left-and-down', () => {
    const alongX = project(12, 0, 0)
    const alongY = project(0, 12, 0)
    expect(alongX.sx).toBeGreaterThan(0)
    expect(alongX.sy).toBeGreaterThan(0)
    expect(alongY.sx).toBeLessThan(0)
    expect(alongY.sy).toBeGreaterThan(0)
  })

  it('round-trips a floor point exactly', () => {
    for (const [x, y] of [
      [0, 0],
      [30, 90],
      [119.5, 0.5],
      [60, 60],
    ]) {
      const p = project(x, y, 0)
      const back = unproject(p.sx, p.sy, 0)
      expect(back.x).toBeCloseTo(x)
      expect(back.y).toBeCloseTo(y)
    }
  })

  it('round-trips on a raised plane too', () => {
    const p = project(24, 36, 40)
    const back = unproject(p.sx, p.sy, 40)
    expect(back.x).toBeCloseTo(24)
    expect(back.y).toBeCloseTo(36)
  })

  it('reads a raised point as further from the camera when unprojected onto the floor', () => {
    // A raised box shares its screen position with a floor point further away,
    // which is exactly why dragging unprojects onto one fixed plane and lets a
    // constant grab offset absorb the difference.
    const raised = project(24, 36, 40)
    const asFloor = unproject(raised.sx, raised.sy, 0)
    expect(asFloor.x).toBeLessThan(24)
    expect(asFloor.y).toBeLessThan(36)
  })
})

describe('cuboidFaces', () => {
  const faces = cuboidFaces(box(0, 0, 12, 12, 0, 12))

  it('emits only the three visible faces', () => {
    expect(faces.map((f) => f.key)).toEqual(['top', 'right', 'front'])
  })

  it('gives each face four corners', () => {
    expect(faces.every((f) => f.points.length === 4)).toBe(true)
  })

  it('shades the top brightest and the front darkest', () => {
    const [top, right, front] = faces
    expect(top.shade).toBeGreaterThan(right.shade)
    expect(right.shade).toBeGreaterThan(front.shade)
  })

  it('draws the top face above the base', () => {
    const top = faces[0].points
    const front = faces[2].points
    expect(Math.min(...top.map((p) => p.sy))).toBeLessThan(Math.max(...front.map((p) => p.sy)))
  })
})

describe('isBehind', () => {
  it('sees a lower-x box as behind', () => {
    expect(isBehind(box(0, 0, 12, 12), box(24, 0, 12, 12))).toBe(true)
    expect(isBehind(box(24, 0, 12, 12), box(0, 0, 12, 12))).toBe(false)
  })

  it('sees a lower-y box as behind', () => {
    expect(isBehind(box(0, 0, 12, 12), box(0, 24, 12, 12))).toBe(true)
  })

  it('sees a box underneath as behind the one stacked on it', () => {
    expect(isBehind(box(0, 0, 12, 12, 0, 12), box(0, 0, 12, 12, 12, 12))).toBe(true)
  })

  it('treats flush boxes as separated', () => {
    expect(isBehind(box(0, 0, 12, 12), box(12, 0, 12, 12))).toBe(true)
  })
})

describe('depthSort', () => {
  const ids = (list: PlacedBox[]) => list.map((b) => b.id)

  it('handles trivial inputs', () => {
    expect(depthSort([])).toEqual([])
    const one: PlacedBox[] = [{ id: 'a', box: box(0, 0, 12, 12) }]
    expect(ids(depthSort(one))).toEqual(['a'])
  })

  it('paints a stack bottom first', () => {
    const boxes: PlacedBox[] = [
      { id: 'top', box: box(0, 0, 12, 12, 12, 12) },
      { id: 'bottom', box: box(0, 0, 12, 12, 0, 12) },
    ]
    expect(ids(depthSort(boxes))).toEqual(['bottom', 'top'])
  })

  it('paints back-wall boxes before door-side boxes', () => {
    const boxes: PlacedBox[] = [
      { id: 'door', box: box(0, 96, 12, 12) },
      { id: 'back', box: box(0, 0, 12, 12) },
    ]
    expect(ids(depthSort(boxes))).toEqual(['back', 'door'])
  })

  it('orders a large box behind a small one resting on it', () => {
    // The naive `x + y + z` sort gets this wrong: the pallet's key is 0 and the
    // small box on top of it also starts at x=0, y=0.
    const boxes: PlacedBox[] = [
      { id: 'small', box: box(0, 0, 12, 12, 6, 12) },
      { id: 'pallet', box: box(0, 0, 96, 96, 0, 6) },
    ]
    expect(ids(depthSort(boxes))).toEqual(['pallet', 'small'])
  })

  it('never drops or duplicates a box', () => {
    const boxes: PlacedBox[] = [
      { id: 'a', box: box(0, 0, 18, 18, 0, 16) },
      { id: 'b', box: box(18, 0, 18, 18, 0, 16) },
      { id: 'c', box: box(0, 18, 18, 18, 0, 16) },
      { id: 'd', box: box(0, 0, 18, 18, 16, 16) },
      { id: 'e', box: box(48, 48, 24, 24, 0, 24) },
    ]
    const result = depthSort(boxes)
    expect(result).toHaveLength(5)
    expect(new Set(ids(result)).size).toBe(5)
  })

  it('never paints an occluding box before the one it hides', () => {
    const boxes: PlacedBox[] = [
      { id: 'a', box: box(0, 0, 18, 18, 0, 16) },
      { id: 'b', box: box(18, 0, 18, 18, 0, 16) },
      { id: 'c', box: box(0, 18, 18, 18, 0, 16) },
      { id: 'd', box: box(0, 0, 18, 18, 16, 16) },
      { id: 'e', box: box(0, 0, 96, 96, 32, 6) },
    ]
    const order = depthSort(boxes)
    for (let i = 0; i < order.length; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        // Only pairs that can actually hide each other constrain the order.
        if (!screenBoundsOverlap(order[i].box, order[j].box)) continue
        expect(isBehind(order[j].box, order[i].box) && !isBehind(order[i].box, order[j].box)).toBe(
          false,
        )
      }
    }
  })

  it('orders diagonally offset boxes without deadlocking', () => {
    // These two each read as "behind" the other, but they share no screen space,
    // so the sort must simply emit both rather than cycle.
    const boxes: PlacedBox[] = [
      { id: 'right', box: box(18, 0, 18, 18) },
      { id: 'left', box: box(0, 18, 18, 18) },
    ]
    expect(ids(depthSort(boxes)).sort()).toEqual(['left', 'right'])
  })
})

describe('screenBoundsOverlap', () => {
  it('is true for a box stacked directly on another', () => {
    expect(screenBoundsOverlap(box(0, 0, 12, 12, 0, 12), box(0, 0, 12, 12, 12, 12))).toBe(true)
  })

  it('is false for boxes at opposite ends of a unit', () => {
    expect(screenBoundsOverlap(box(0, 0, 12, 12), box(100, 100, 12, 12))).toBe(false)
  })
})

describe('shadeColor', () => {
  it('leaves a colour alone at full brightness', () => {
    expect(shadeColor('#4f83cc', 1)).toBe('#4f83cc')
  })

  it('darkens toward black', () => {
    expect(shadeColor('#ffffff', 0.5)).toBe('#808080')
    expect(shadeColor('#4f83cc', 0)).toBe('#000000')
  })

  it('accepts shorthand hex', () => {
    expect(shadeColor('#fff', 1)).toBe('#ffffff')
  })
})

describe('screenCoverage', () => {
  it('is 1 when a box covers its own rectangle', () => {
    const b = box(0, 0, 18, 18, 0, 16)
    expect(screenCoverage(b, b)).toBeCloseTo(1)
  })

  it('is 0 for boxes at opposite ends of a unit', () => {
    expect(screenCoverage(box(0, 0, 12, 12), box(100, 100, 12, 12))).toBe(0)
  })

  it('stays small for a tall box that merely grazes a distant one', () => {
    // A 48" wardrobe box has a tall projected rectangle that clips neighbours
    // it does not visually cover. Fading on any contact would dim the unit.
    const wardrobe = box(18, 0, 24, 21, 0, 48)
    const distantTote = box(84, 0, 30, 20, 0, 15)
    expect(screenCoverage(wardrobe, distantTote)).toBeLessThan(0.12)
  })

  it('is large for a box genuinely stacked on the reference', () => {
    expect(screenCoverage(box(0, 0, 18, 18, 0, 16), box(0, 0, 18, 18, 16, 16))).toBeGreaterThan(0.12)
  })
})
