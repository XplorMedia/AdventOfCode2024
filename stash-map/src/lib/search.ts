import type { Container, ContainerType, Database, Item, StorageUnit } from '../types'
import { footprintOf } from './geometry'
import { formatInches } from './measure'

export interface LocationDescription {
  unitName: string
  /** null when the item is loose in the unit rather than boxed. */
  containerName: string | null
  /** Plain-language corner, e.g. "back left" - what you scan for from the door. */
  zone: string
  /** Tape-measure detail, e.g. `2' 6" from the left wall, 7' from the back`. */
  detail: string
  /** "on the floor" or "stacked 1' 6" up". */
  level: string
}

export interface SearchHit {
  item: Item
  unit: StorageUnit
  container: Container | null
  containerType: ContainerType | null
  score: number
  location: LocationDescription
}

function lateralWord(centerX: number, width: number): string {
  const t = width > 0 ? centerX / width : 0.5
  if (t < 1 / 3) return 'left'
  if (t < 2 / 3) return 'center'
  return 'right'
}

function depthWord(centerY: number, depth: number): string {
  const t = depth > 0 ? centerY / depth : 0.5
  if (t < 1 / 3) return 'back'
  if (t < 2 / 3) return 'middle'
  return 'front'
}

export function describeLocation(
  unit: StorageUnit,
  container: Container | null,
  type: ContainerType | null,
): LocationDescription {
  if (!container) {
    return {
      unitName: unit.name,
      containerName: null,
      zone: 'loose in the unit',
      detail: 'Not assigned to a box yet',
      level: '',
    }
  }

  const fp = footprintOf(container, type ?? undefined)
  const lateral = lateralWord(fp.x + fp.w / 2, unit.width)
  const depthPos = depthWord(fp.y + fp.d / 2, unit.depth)

  const zone =
    lateral === 'center' && depthPos === 'middle'
      ? 'center of the unit'
      : `${depthPos} ${lateral}`.replace('middle center', 'middle')

  const detail = `${formatInches(fp.x)} from the left wall, ${formatInches(fp.y)} from the back wall`
  const level = container.z <= 0 ? 'on the floor' : `stacked ${formatInches(container.z)} up`

  return {
    unitName: unit.name,
    containerName: container.label || type?.name || 'Box',
    zone: depthPos === 'front' ? `${zone} (near the door)` : zone,
    detail,
    level,
  }
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

/** Score one token against one field. Exact word > prefix > substring. */
function scoreField(token: string, field: string | undefined, weight: number): number {
  if (!field) return 0
  const haystack = field.toLowerCase()
  if (haystack === token) return weight * 3
  const words = haystack.split(/[\s,\-_/]+/)
  if (words.includes(token)) return weight * 2.5
  if (words.some((w) => w.startsWith(token))) return weight * 2
  if (haystack.includes(token)) return weight
  return 0
}

/**
 * Find items matching every token in the query (AND semantics - typing more
 * words narrows results, which is what you want standing in a full unit).
 */
export function searchItems(db: Database, query: string, unitId?: string): SearchHit[] {
  const tokens = tokenize(query)
  if (tokens.length === 0) return []

  const unitsById = new Map(db.units.map((u) => [u.id, u]))
  const containersById = new Map(db.containers.map((c) => [c.id, c]))
  const typesById = new Map(db.containerTypes.map((t) => [t.id, t]))

  const hits: SearchHit[] = []

  for (const item of db.items) {
    if (unitId && item.unitId !== unitId) continue
    const unit = unitsById.get(item.unitId)
    if (!unit) continue

    const container = item.containerId ? containersById.get(item.containerId) ?? null : null
    const type = container ? typesById.get(container.typeId) ?? null : null

    let total = 0
    let everyTokenMatched = true

    for (const token of tokens) {
      const best = Math.max(
        scoreField(token, item.name, 10),
        ...item.tags.map((tag) => scoreField(token, tag, 7)),
        scoreField(token, item.notes, 3),
        scoreField(token, container?.label, 4),
        scoreField(token, type?.name, 3),
        scoreField(token, unit.name, 2),
      )
      if (best === 0) {
        everyTokenMatched = false
        break
      }
      total += best
    }

    if (!everyTokenMatched) continue

    hits.push({
      item,
      unit,
      container,
      containerType: type,
      score: total,
      location: describeLocation(unit, container, type),
    })
  }

  return hits.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
}
