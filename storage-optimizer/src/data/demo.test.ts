import { describe, expect, it } from 'vitest'
import type { PlacedBox } from '../types'
import { boxOf, checkFit, isSupported, volumeCubicFeet } from '../lib/geometry'
import { depthSort, isBehind, screenBoundsOverlap } from '../lib/iso'
import { migrate } from './persistence'
import { DEMO_UNIT, demoContainers, demoDatabase, demoItems } from './demo'

const db = migrate(demoDatabase())
const typesById = new Map(db.containerTypes.map((t) => [t.id, t]))
const containers = demoContainers()
const boxes: PlacedBox[] = containers.map((c) => ({ id: c.id, box: boxOf(c, typesById.get(c.typeId)) }))

describe('the 9x6x9 stress scene', () => {
  it('is a 9\' x 6\' unit with a 9\' ceiling', () => {
    expect([DEMO_UNIT.width, DEMO_UNIT.depth, DEMO_UNIT.height]).toEqual([108, 72, 108])
  })

  it('holds fourteen boxes', () => {
    expect(containers).toHaveLength(14)
  })

  it('references only container types that exist', () => {
    for (const container of containers) {
      expect(typesById.has(container.typeId), `unknown type ${container.typeId}`).toBe(true)
    }
  })

  it('survives the import path that a pasted backup would take', () => {
    // containerTypes ships empty; migrate() must supply every built-in preset.
    expect(demoDatabase().containerTypes).toHaveLength(0)
    expect(db.containerTypes.length).toBeGreaterThanOrEqual(10)
  })
})

describe('every placement is legal', () => {
  // The real check the drag handler runs, applied to all fourteen at once.
  it.each(containers.map((c) => [c.label ?? c.id, c.id] as const))(
    'places "%s" without hitting a wall, the ceiling or another box',
    (_label, id) => {
      const candidate = boxes.find((b) => b.id === id)!
      expect(checkFit(candidate.box, id, DEMO_UNIT, boxes)).toEqual([])
    },
  )

  it('keeps every box inside the footprint of the unit', () => {
    for (const { id, box } of boxes) {
      expect(box.x, id).toBeGreaterThanOrEqual(0)
      expect(box.y, id).toBeGreaterThanOrEqual(0)
      expect(box.x + box.w, id).toBeLessThanOrEqual(DEMO_UNIT.width)
      expect(box.y + box.d, id).toBeLessThanOrEqual(DEMO_UNIT.depth)
      expect(box.z + box.h, id).toBeLessThanOrEqual(DEMO_UNIT.height)
    }
  })

  it('rests every stacked box on a real surface rather than mid-air', () => {
    for (const { id, box } of boxes) {
      const label = containers.find((c) => c.id === id)?.label
      expect(isSupported(box, id, boxes), `${label} floats`).toBe(true)
    }
  })
})

describe('the scene actually stresses what it claims to', () => {
  it('stacks rather than spreading out - the floor is too small not to', () => {
    const stacked = containers.filter((c) => c.z > 0)
    expect(stacked.length).toBeGreaterThanOrEqual(6)
  })

  it('includes a three-high stack', () => {
    // The camping tote -> Christmas tote -> books column.
    const column = containers.filter((c) => c.x === 84 && c.y === 0)
    expect(column).toHaveLength(3)
    expect(column.map((c) => c.z).sort((a, b) => a - b)).toEqual([0, 15, 28])
  })

  it('puts boxes flush against each other without reading as a collision', () => {
    const left = boxes.find((b) => b.id === 'demo_b09')!
    const right = boxes.find((b) => b.id === 'demo_b10')!
    expect(left.box.x + left.box.w).toBe(right.box.x)
    expect(checkFit(right.box, right.id, DEMO_UNIT, boxes)).toEqual([])
  })

  it('parks a box hard against the door', () => {
    const atDoor = boxes.find((b) => b.id === 'demo_b14')!
    expect(atDoor.box.y + atDoor.box.d).toBe(DEMO_UNIT.depth)
  })

  it('creates real occlusion for the isometric view to handle', () => {
    // At least one pair where a taller box in front covers one behind it.
    const occluded = boxes.filter((candidate) =>
      boxes.some(
        (front) =>
          front.id !== candidate.id &&
          screenBoundsOverlap(candidate.box, front.box) &&
          isBehind(candidate.box, front.box) &&
          front.box.h > candidate.box.h,
      ),
    )
    expect(occluded.length).toBeGreaterThan(0)
  })

  it('fills a serious share of the unit', () => {
    const packed = boxes.reduce((sum, b) => sum + volumeCubicFeet(b.box), 0)
    const capacity = volumeCubicFeet({ w: 108, d: 72, h: 108 })
    expect(packed / capacity).toBeGreaterThan(0.1)
  })
})

describe('depth sorting holds up on the full scene', () => {
  const ordered = depthSort(boxes)

  it('returns every box exactly once', () => {
    expect(ordered).toHaveLength(14)
    expect(new Set(ordered.map((b) => b.id)).size).toBe(14)
  })

  it('never paints an occluding box before the one it hides', () => {
    for (let i = 0; i < ordered.length; i += 1) {
      for (let j = i + 1; j < ordered.length; j += 1) {
        if (!screenBoundsOverlap(ordered[i].box, ordered[j].box)) continue
        const wrongWayRound =
          isBehind(ordered[j].box, ordered[i].box) && !isBehind(ordered[i].box, ordered[j].box)
        expect(wrongWayRound, `${ordered[j].id} painted after ${ordered[i].id}`).toBe(false)
      }
    }
  })

  it('paints each stack bottom to top', () => {
    const position = new Map(ordered.map((b, index) => [b.id, index]))
    for (const column of [
      ['demo_b04', 'demo_b07', 'demo_b08'],
      ['demo_b09', 'demo_b12'],
      ['demo_b03', 'demo_b05'],
    ]) {
      for (let i = 1; i < column.length; i += 1) {
        expect(position.get(column[i])!).toBeGreaterThan(position.get(column[i - 1])!)
      }
    }
  })
})

describe('the contents are searchable', () => {
  it('puts items in most of the boxes', () => {
    const withItems = new Set(demoItems().map((i) => i.containerId))
    expect(withItems.size).toBeGreaterThanOrEqual(12)
  })

  it('points every item at a box that exists', () => {
    const ids = new Set(containers.map((c) => c.id))
    for (const item of demoItems()) {
      expect(ids.has(item.containerId!), `${item.name} → ${item.containerId}`).toBe(true)
    }
  })
})
