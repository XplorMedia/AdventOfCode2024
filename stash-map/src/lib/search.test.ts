import { describe, expect, it } from 'vitest'
import type { Database } from '../types'
import { OWNER_LOCAL } from '../types'
import { describeLocation, searchItems } from './search'

const db: Database = {
  version: 1,
  units: [{ id: 'u1', ownerId: OWNER_LOCAL, name: 'Unit A', width: 120, depth: 120, height: 96 }],
  containerTypes: [
    { id: 't1', ownerId: OWNER_LOCAL, name: 'Medium box', width: 18, depth: 18, height: 16, color: '#fff' },
  ],
  containers: [
    { id: 'c1', ownerId: OWNER_LOCAL, unitId: 'u1', typeId: 't1', label: 'Kitchen', x: 6, y: 6, z: 0, rotation: 0 },
    { id: 'c2', ownerId: OWNER_LOCAL, unitId: 'u1', typeId: 't1', label: 'Garage', x: 96, y: 96, z: 18, rotation: 0 },
  ],
  items: [
    { id: 'i1', ownerId: OWNER_LOCAL, unitId: 'u1', containerId: 'c1', name: 'Cast iron skillet', quantity: 1, tags: ['kitchen', 'heavy'] },
    { id: 'i2', ownerId: OWNER_LOCAL, unitId: 'u1', containerId: 'c2', name: 'Cordless drill', quantity: 1, tags: ['tools'] },
    { id: 'i3', ownerId: OWNER_LOCAL, unitId: 'u1', containerId: null, name: 'Bike', quantity: 1, tags: [] },
  ],
}

describe('searchItems', () => {
  it('finds an item by name', () => {
    expect(searchItems(db, 'drill').map((h) => h.item.id)).toEqual(['i2'])
  })

  it('finds an item by tag', () => {
    expect(searchItems(db, 'tools').map((h) => h.item.id)).toEqual(['i2'])
  })

  it('is case insensitive', () => {
    expect(searchItems(db, 'SKILLET').map((h) => h.item.id)).toEqual(['i1'])
  })

  it('matches on partial words', () => {
    expect(searchItems(db, 'skil').map((h) => h.item.id)).toEqual(['i1'])
  })

  it('requires every token to match', () => {
    expect(searchItems(db, 'cordless drill')).toHaveLength(1)
    expect(searchItems(db, 'cordless skillet')).toHaveLength(0)
  })

  it('matches through the containing box label', () => {
    expect(searchItems(db, 'garage').map((h) => h.item.id)).toEqual(['i2'])
  })

  it('returns nothing for an empty query', () => {
    expect(searchItems(db, '   ')).toEqual([])
  })

  it('can be scoped to one unit', () => {
    expect(searchItems(db, 'drill', 'u2')).toHaveLength(0)
  })

  it('ranks an exact name match above an incidental one', () => {
    const hits = searchItems(db, 'bike')
    expect(hits[0].item.id).toBe('i3')
  })

  it('attaches a location to every hit', () => {
    const [hit] = searchItems(db, 'drill')
    expect(hit.location.containerName).toBe('Garage')
    expect(hit.location.level).toBe(`stacked 1' 6" up`)
  })
})

describe('describeLocation', () => {
  const unit = db.units[0]
  const type = db.containerTypes[0]

  it('describes the back-left corner', () => {
    const location = describeLocation(unit, db.containers[0], type)
    expect(location.zone).toBe('back left')
    expect(location.level).toBe('on the floor')
    expect(location.detail).toBe('6" from the left wall, 6" from the back wall')
  })

  it('flags the front of the unit as near the door', () => {
    const location = describeLocation(unit, db.containers[1], type)
    expect(location.zone).toContain('near the door')
    expect(location.zone).toContain('front right')
  })

  it('handles a loose item with no box', () => {
    const location = describeLocation(unit, null, null)
    expect(location.containerName).toBeNull()
    expect(location.zone).toBe('loose in the unit')
  })
})
