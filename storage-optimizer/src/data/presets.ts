import type { ContainerType, StorageUnit } from '../types'
import { OWNER_LOCAL } from '../types'

/** Real-world box and tote sizes, in inches. Everything here is copyable and
 *  editable - these are just the sizes most people already own. */
export const BUILT_IN_CONTAINER_TYPES: ContainerType[] = [
  { id: 'ct_small', name: 'Small box (book)', width: 16, depth: 12, height: 12, color: '#4f83cc' },
  { id: 'ct_medium', name: 'Medium box', width: 18, depth: 18, height: 16, color: '#4aa88c' },
  { id: 'ct_large', name: 'Large box', width: 18, depth: 18, height: 24, color: '#c98a3e' },
  { id: 'ct_xlarge', name: 'X-large box', width: 24, depth: 18, height: 24, color: '#b1603f' },
  { id: 'ct_wardrobe', name: 'Wardrobe box', width: 24, depth: 21, height: 48, color: '#8064b0' },
  { id: 'ct_dishbarrel', name: 'Dish barrel', width: 18, depth: 18, height: 28, color: '#4f9ba6' },
  { id: 'ct_tote18', name: 'Tote, 18 gal', width: 24, depth: 16, height: 13, color: '#5c8f4a' },
  { id: 'ct_tote27', name: 'Tote, 27 gal', width: 30, depth: 20, height: 15, color: '#3f7f6c' },
  { id: 'ct_filebox', name: "Banker's file box", width: 15, depth: 12, height: 10, color: '#9a6b8f' },
  { id: 'ct_furniture', name: 'Furniture / odd item', width: 36, depth: 24, height: 30, color: '#6f7683' },
].map((t) => ({ ...t, ownerId: OWNER_LOCAL, builtIn: true }))

/** A 10x10 unit with an 8' ceiling - the most common size rented. */
export function starterUnit(id: string): StorageUnit {
  return {
    id,
    ownerId: OWNER_LOCAL,
    name: 'Unit A',
    width: 120,
    depth: 120,
    height: 96,
    notes: '',
  }
}

/** Palette offered when creating a custom box type. */
export const COLOR_CHOICES = [
  '#4f83cc',
  '#4aa88c',
  '#c98a3e',
  '#b1603f',
  '#8064b0',
  '#4f9ba6',
  '#5c8f4a',
  '#3f7f6c',
  '#9a6b8f',
  '#6f7683',
]
