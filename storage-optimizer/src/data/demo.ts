import type { Container, Database, Item, StorageUnit } from '../types'
import { OWNER_LOCAL } from '../types'
import { SCHEMA_VERSION } from './persistence'

/**
 * A deliberately packed 9' x 6' unit with a 9' ceiling - a small floor and a
 * high ceiling, so the only way to fit fourteen boxes is to stack.
 *
 * This exists to stress the parts that are hard to eyeball: three-high stacks,
 * boxes flush against each other (which must not read as collisions), 4' wardrobe
 * boxes at the back hiding shorter boxes behind them, and a box pushed right up
 * against the door. `demo.test.ts` asserts every placement here is legal using
 * the same checkFit the drag handler uses, so this doubles as a fixture.
 */

const UNIT_ID = 'demo_unit'

export const DEMO_UNIT: StorageUnit = {
  id: UNIT_ID,
  ownerId: OWNER_LOCAL,
  name: "Unit 214 (9' × 6')",
  width: 108,
  depth: 72,
  height: 108,
  facility: 'StorQuest — aisle C',
  notes: 'Gate code 4417 · access 6am–10pm',
}

interface Placement {
  id: string
  typeId: string
  label: string
  x: number
  y: number
  z: number
  rotation: 0 | 90
}

/**
 * Back wall first, then the middle band, then the door end - the order you'd
 * actually load a unit in. Stacks are built bottom-up.
 */
const PLACEMENTS: Placement[] = [
  // Back wall: two wardrobe boxes and a dresser, all 4' or taller.
  { id: 'demo_b01', typeId: 'ct_wardrobe', label: 'Winter coats', x: 0, y: 0, z: 0, rotation: 0 },
  { id: 'demo_b02', typeId: 'ct_wardrobe', label: 'Suits & dresses', x: 24, y: 0, z: 0, rotation: 0 },
  { id: 'demo_b03', typeId: 'ct_furniture', label: 'Dresser', x: 48, y: 0, z: 0, rotation: 0 },
  { id: 'demo_b04', typeId: 'ct_tote27', label: 'Camping gear', x: 84, y: 0, z: 0, rotation: 90 },

  // Second tier, resting on the dresser (30" top) and the tote (15" top).
  { id: 'demo_b05', typeId: 'ct_xlarge', label: 'Kitchen — pots', x: 48, y: 0, z: 30, rotation: 0 },
  { id: 'demo_b06', typeId: 'ct_filebox', label: 'Tax records', x: 72, y: 0, z: 30, rotation: 90 },
  { id: 'demo_b07', typeId: 'ct_tote18', label: 'Christmas', x: 84, y: 0, z: 15, rotation: 90 },

  // Third tier - the deepest stack in the unit sits on the Christmas tote.
  { id: 'demo_b08', typeId: 'ct_small', label: 'Books — hardcover', x: 84, y: 0, z: 28, rotation: 90 },

  // Middle band: three boxes flush against each other, two of them stacked on.
  { id: 'demo_b09', typeId: 'ct_large', label: 'Garage — tools', x: 0, y: 24, z: 0, rotation: 0 },
  { id: 'demo_b10', typeId: 'ct_large', label: 'Garage — hardware', x: 18, y: 24, z: 0, rotation: 0 },
  { id: 'demo_b11', typeId: 'ct_dishbarrel', label: 'Dishes', x: 36, y: 24, z: 0, rotation: 0 },
  { id: 'demo_b12', typeId: 'ct_medium', label: 'Linens', x: 0, y: 24, z: 24, rotation: 0 },
  { id: 'demo_b13', typeId: 'ct_medium', label: "Kids' clothes", x: 18, y: 24, z: 24, rotation: 0 },

  // Hard against the door, so the front edge gets exercised too.
  { id: 'demo_b14', typeId: 'ct_tote27', label: 'Sports equipment', x: 0, y: 52, z: 0, rotation: 0 },
]

/** [containerId, name, quantity, tags] */
const CONTENTS: Array<[string, string, number, string[]]> = [
  ['demo_b01', 'Down parkas', 3, ['winter', 'coats']],
  ['demo_b01', 'Ski bibs', 2, ['winter', 'ski']],
  ['demo_b02', 'Wedding suit', 1, ['formal']],
  ['demo_b03', 'Bedding — queen', 2, ['linens']],
  ['demo_b04', '4-person tent', 1, ['camping', 'outdoor']],
  ['demo_b04', 'Sleeping bags', 4, ['camping', 'outdoor']],
  ['demo_b04', 'Camp stove', 1, ['camping']],
  ['demo_b05', 'Cast iron skillet', 1, ['kitchen', 'heavy']],
  ['demo_b05', 'Stock pot', 1, ['kitchen']],
  ['demo_b06', 'Tax returns 2019–2023', 5, ['documents', 'important']],
  ['demo_b06', 'Passports', 2, ['documents', 'important']],
  ['demo_b07', 'Tree lights', 8, ['christmas', 'decorations']],
  ['demo_b07', 'Ornament box', 3, ['christmas', 'fragile']],
  ['demo_b08', 'Hardcover novels', 22, ['books']],
  ['demo_b09', 'Cordless drill', 1, ['tools', 'garage']],
  ['demo_b09', 'Circular saw', 1, ['tools', 'garage']],
  ['demo_b09', 'Socket set', 1, ['tools']],
  ['demo_b10', 'Screws & anchors', 6, ['hardware', 'garage']],
  ['demo_b11', 'Dinner plates', 12, ['kitchen', 'fragile']],
  ['demo_b11', 'Wine glasses', 8, ['kitchen', 'fragile']],
  ['demo_b12', 'Bath towels', 10, ['linens']],
  ['demo_b13', "Toddler clothes 2T", 1, ['kids', 'clothes']],
  ['demo_b14', 'Camp chairs', 4, ['outdoor']],
  ['demo_b14', 'Soccer ball', 2, ['sports', 'kids']],
]

export function demoContainers(): Container[] {
  return PLACEMENTS.map((p) => ({
    id: p.id,
    ownerId: OWNER_LOCAL,
    unitId: UNIT_ID,
    typeId: p.typeId,
    label: p.label,
    x: p.x,
    y: p.y,
    z: p.z,
    rotation: p.rotation,
  }))
}

export function demoItems(): Item[] {
  return CONTENTS.map(([containerId, name, quantity, tags], index) => ({
    id: `demo_i${String(index + 1).padStart(2, '0')}`,
    ownerId: OWNER_LOCAL,
    unitId: UNIT_ID,
    containerId,
    name,
    quantity,
    tags,
  }))
}

/**
 * The whole scene as a database. containerTypes is left empty on purpose - the
 * import path merges in every built-in preset, and these placements reference
 * only built-in ids.
 */
export function demoDatabase(): Database {
  return {
    version: SCHEMA_VERSION,
    units: [DEMO_UNIT],
    containerTypes: [],
    containers: demoContainers(),
    items: demoItems(),
  }
}
