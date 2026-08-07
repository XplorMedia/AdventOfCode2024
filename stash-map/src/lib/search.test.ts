import { describe, expect, it } from 'vitest'
import type { Database } from '../types'
import { OWNER_LOCAL } from '../types'
import { describeLocation, groupHitsByUnit, matchedContainerIds, searchItems } from './search'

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

  it('prefers items matching every token', () => {
    const hits = searchItems(db, 'cordless drill')
    expect(hits).toHaveLength(1)
    expect(hits[0].matchedAll).toBe(true)
  })

  it('widens to partial matches only when nothing matches every token', () => {
    // "cordless skillet" describes no single item, so returning nothing would
    // just be unhelpful - both near-matches come back flagged as partial.
    const hits = searchItems(db, 'cordless skillet')
    expect(hits).toHaveLength(2)
    expect(hits.every((h) => !h.matchedAll)).toBe(true)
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

describe('typo tolerance', () => {
  it('finds an item through a dropped letter', () => {
    expect(searchItems(db, 'drll').map((h) => h.item.id)).toEqual(['i2'])
  })

  it('finds an item through a doubled-letter mistake', () => {
    expect(searchItems(db, 'skilet').map((h) => h.item.id)).toEqual(['i1'])
  })

  it('marks a hit that only survived by typo tolerance', () => {
    expect(searchItems(db, 'drll')[0].fuzzy).toBe(true)
    expect(searchItems(db, 'drill')[0].fuzzy).toBe(false)
  })

  it('ranks an exact match above a typo match', () => {
    // "bike" is exact for i3; it is also one edit from the "hike" nobody owns,
    // so the exact item must come first regardless.
    const hits = searchItems(db, 'bike')
    expect(hits[0].item.id).toBe('i3')
    expect(hits[0].fuzzy).toBe(false)
  })

  it('does not fuzz a query too short to be distinctive', () => {
    // A two-letter query still prefix-matches, which is useful and precise...
    expect(searchItems(db, 'bi').map((h) => h.item.id)).toEqual(['i3'])
    // ...but gets no typo budget, or it would match most of the inventory.
    expect(searchItems(db, 'bk')).toHaveLength(0)
  })

  it('leaves genuinely unrelated words alone', () => {
    expect(searchItems(db, 'hammer')).toHaveLength(0)
  })

  it('does not apply typo tolerance to free-text notes', () => {
    const withNote = {
      ...db,
      items: [{ ...db.items[0], id: 'n1', name: 'Widget', notes: 'shelf bracket', tags: [] }],
    }
    expect(searchItems(withNote, 'bracket').map((h) => h.item.id)).toEqual(['n1'])
    expect(searchItems(withNote, 'brackett')).toHaveLength(0)
  })
})

describe('multi-word fallback', () => {
  it('still narrows when every word matches', () => {
    const hits = searchItems(db, 'cordless drill')
    expect(hits).toHaveLength(1)
    expect(hits[0].matchedAll).toBe(true)
  })

  it('falls back to any word rather than returning nothing', () => {
    const hits = searchItems(db, 'drill skillet')
    expect(hits.map((h) => h.item.id).sort()).toEqual(['i1', 'i2'])
    expect(hits.every((h) => !h.matchedAll)).toBe(true)
  })

  it('ranks items matching more words first', () => {
    const hits = searchItems(db, 'cast iron bike')
    expect(hits[0].item.id).toBe('i1')
    expect(hits[0].matchedTokens).toBe(2)
  })

  it('reports nothing when no word matches at all', () => {
    expect(searchItems(db, 'hammer anvil')).toHaveLength(0)
  })
})

describe('matchedContainerIds', () => {
  it('collects the boxes to light up in one unit', () => {
    expect([...matchedContainerIds(searchItems(db, 'fragile'), 'u1')]).toEqual([])
    expect([...matchedContainerIds(searchItems(db, 'drill'), 'u1')]).toEqual(['c2'])
  })

  it('ignores hits belonging to another unit', () => {
    expect([...matchedContainerIds(searchItems(db, 'drill'), 'other')]).toEqual([])
  })

  it('skips loose items, which have no box to highlight', () => {
    expect([...matchedContainerIds(searchItems(db, 'bike'), 'u1')]).toEqual([])
  })
})

describe('groupHitsByUnit', () => {
  it('groups every hit under its unit', () => {
    const groups = groupHitsByUnit(searchItems(db, 'skillet drill bike'))
    expect(groups).toHaveLength(1)
    expect(groups[0].unit.id).toBe('u1')
    expect(groups[0].hits).toHaveLength(3)
  })

  it('returns nothing for no hits', () => {
    expect(groupHitsByUnit([])).toEqual([])
  })
})
