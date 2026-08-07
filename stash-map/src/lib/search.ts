import type { Container, ContainerType, Database, Item, StorageUnit } from '../types'
import { footprintOf } from './geometry'
import { formatInches } from './measure'
import { fuzzyFieldDistance } from './fuzzy'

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
  /** How many query words this item matched. */
  matchedTokens: number
  /** False when this only surfaced through the any-word fallback. */
  matchedAll: boolean
  /** True when at least one word only matched by typo tolerance. */
  fuzzy: boolean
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

interface FieldScore {
  score: number
  fuzzy: boolean
}

const NO_MATCH: FieldScore = { score: 0, fuzzy: false }

/**
 * Score one token against one field, best tier first: whole-field equality,
 * exact word, prefix, substring, then - only where `fuzzy` is allowed - typo
 * tolerance.
 *
 * The fuzzy tier is worth less than a plain substring on purpose. A typo match
 * should surface an item nothing else found, never outrank something the user
 * actually typed correctly.
 */
function scoreField(
  token: string,
  field: string | undefined,
  weight: number,
  fuzzy: boolean,
): FieldScore {
  if (!field) return NO_MATCH
  const haystack = field.toLowerCase()
  if (haystack === token) return { score: weight * 3, fuzzy: false }

  const words = haystack.split(/[\s,\-_/]+/).filter(Boolean)
  if (words.includes(token)) return { score: weight * 2.5, fuzzy: false }
  if (words.some((w) => w.startsWith(token))) return { score: weight * 2, fuzzy: false }
  if (haystack.includes(token)) return { score: weight, fuzzy: false }

  if (fuzzy) {
    const distance = fuzzyFieldDistance(token, haystack, words)
    if (distance !== null) {
      // Closer typos rank above sloppier ones, all below any literal match.
      return { score: weight * (0.6 / (1 + distance)), fuzzy: true }
    }
  }

  return NO_MATCH
}

/**
 * Best score for one token across everything an item is reachable by.
 *
 * Typo tolerance applies to names, tags and box labels - things people name
 * deliberately. Notes, box sizes and unit names match literally only; fuzzing
 * free text is where the false positives come from.
 */
function scoreToken(
  token: string,
  item: Item,
  container: Container | null,
  type: ContainerType | null,
  unit: StorageUnit,
): FieldScore {
  const candidates: FieldScore[] = [
    scoreField(token, item.name, 10, true),
    ...item.tags.map((tag) => scoreField(token, tag, 7, true)),
    scoreField(token, container?.label, 4, true),
    scoreField(token, item.notes, 3, false),
    scoreField(token, type?.name, 3, false),
    scoreField(token, unit.name, 2, false),
  ]

  let best = NO_MATCH
  for (const candidate of candidates) {
    if (candidate.score > best.score) best = candidate
  }
  return best
}

/**
 * Find items matching the query.
 *
 * Every word must match first, so adding words narrows - what you want standing
 * in a packed unit. If nothing matches all of them, it falls back to items
 * matching any word, ranked by how many they hit, so "drill saw" returns both
 * tools rather than nothing at all.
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
    let matchedTokens = 0
    let usedFuzzy = false

    for (const token of tokens) {
      const best = scoreToken(token, item, container, type, unit)
      if (best.score === 0) continue
      total += best.score
      matchedTokens += 1
      if (best.fuzzy) usedFuzzy = true
    }

    if (matchedTokens === 0) continue

    hits.push({
      item,
      unit,
      container,
      containerType: type,
      score: total,
      matchedTokens,
      matchedAll: matchedTokens === tokens.length,
      fuzzy: usedFuzzy,
      location: describeLocation(unit, container, type),
    })
  }

  // Prefer the strict reading; only widen when it turns up nothing.
  const strict = hits.filter((hit) => hit.matchedAll)
  const results = strict.length > 0 ? strict : hits

  return results.sort(
    (a, b) =>
      b.matchedTokens - a.matchedTokens ||
      b.score - a.score ||
      a.item.name.localeCompare(b.item.name),
  )
}

/** Ids of containers in `unitId` holding at least one hit - the boxes to light up. */
export function matchedContainerIds(hits: SearchHit[], unitId: string): Set<string> {
  const ids = new Set<string>()
  for (const hit of hits) {
    if (hit.unit.id === unitId && hit.container) ids.add(hit.container.id)
  }
  return ids
}

/** Hits grouped by unit, strongest unit first, for the results panel. */
export function groupHitsByUnit(hits: SearchHit[]): Array<{ unit: StorageUnit; hits: SearchHit[] }> {
  const groups = new Map<string, { unit: StorageUnit; hits: SearchHit[] }>()
  for (const hit of hits) {
    const group = groups.get(hit.unit.id)
    if (group) group.hits.push(hit)
    else groups.set(hit.unit.id, { unit: hit.unit, hits: [hit] })
  }
  // hits arrive sorted, so each group's first entry is its best.
  return [...groups.values()].sort((a, b) => b.hits[0].score - a.hits[0].score)
}
