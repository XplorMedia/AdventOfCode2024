import type { Database } from '../types'
import { newId } from '../lib/id'
import { BUILT_IN_CONTAINER_TYPES, starterUnit } from './presets'

export const SCHEMA_VERSION = 1
const STORAGE_KEY = 'storage-optimizer.db.v1'

/**
 * Everything the app does to persistent data goes through this interface. Today
 * it's backed by localStorage; the multi-user build swaps in an adapter that
 * talks to an API without any component changing.
 */
export interface StorageAdapter {
  load(): Database | null
  save(db: Database): void
  clear(): void
}

export const localStorageAdapter: StorageAdapter = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? (JSON.parse(raw) as Database) : null
    } catch {
      // Corrupt or unavailable storage shouldn't hard-fail the app.
      return null
    }
  },
  save(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
    } catch {
      // Quota exceeded or private mode - the in-memory db stays usable.
    }
  },
  clear() {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* nothing useful to do */
    }
  },
}

export function emptyDatabase(): Database {
  return {
    version: SCHEMA_VERSION,
    units: [starterUnit(newId('unit'))],
    containerTypes: [...BUILT_IN_CONTAINER_TYPES],
    containers: [],
    items: [],
  }
}

/**
 * Bring a loaded database up to the current shape. Built-in types are re-merged
 * every load so new presets show up for people with existing data.
 */
export function migrate(raw: Database): Database {
  const existingTypeIds = new Set(raw.containerTypes?.map((t) => t.id) ?? [])
  const missingBuiltIns = BUILT_IN_CONTAINER_TYPES.filter((t) => !existingTypeIds.has(t.id))

  return {
    version: SCHEMA_VERSION,
    units: raw.units ?? [],
    containerTypes: [...(raw.containerTypes ?? []), ...missingBuiltIns],
    containers: (raw.containers ?? []).map((c) => ({ ...c, rotation: c.rotation === 90 ? 90 : 0 })),
    items: (raw.items ?? []).map((i) => ({ ...i, tags: i.tags ?? [], quantity: i.quantity ?? 1 })),
  }
}

/** Validate a pasted/uploaded JSON blob before letting it replace live data. */
export function parseImport(json: string): { ok: true; db: Database } | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: "That doesn't look like valid JSON." }
  }

  const candidate = parsed as Partial<Database>
  const arrays: Array<keyof Database> = ['units', 'containerTypes', 'containers', 'items']
  for (const key of arrays) {
    if (!Array.isArray(candidate[key])) {
      return { ok: false, error: `Missing or invalid "${key}" list.` }
    }
  }

  return { ok: true, db: migrate(candidate as Database) }
}
