import { useSyncExternalStore } from 'react'
import type { Container, ContainerType, Database, Item, Rotation, StorageUnit } from '../types'
import { OWNER_LOCAL } from '../types'
import { newId } from '../lib/id'
import { emptyDatabase, localStorageAdapter, migrate, type StorageAdapter } from './persistence'
import { starterUnit } from './presets'

let adapter: StorageAdapter = localStorageAdapter
let db: Database = init()

const listeners = new Set<() => void>()

function init(): Database {
  const loaded = adapter.load()
  return loaded ? migrate(loaded) : emptyDatabase()
}

function commit(next: Database): void {
  db = next
  adapter.save(db)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function snapshot(): Database {
  return db
}

/** Read the whole database. Small enough that fine-grained selectors would be
 *  premature - a storage unit holds hundreds of items, not millions. */
export function useDatabase(): Database {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function getDatabase(): Database {
  return db
}

/** Swap the persistence layer - used by tests today, by the API client later. */
export function setAdapter(next: StorageAdapter): void {
  adapter = next
  commit(init())
}

function replaceIn<T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] {
  return list.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
}

export const actions = {
  // ---- units -------------------------------------------------------------
  addUnit(input: Omit<StorageUnit, 'id' | 'ownerId'>): StorageUnit {
    const unit: StorageUnit = { ...input, id: newId('unit'), ownerId: OWNER_LOCAL }
    commit({ ...db, units: [...db.units, unit] })
    return unit
  },

  updateUnit(id: string, patch: Partial<StorageUnit>): void {
    commit({ ...db, units: replaceIn(db.units, id, patch) })
  },

  /** Deleting a unit takes its boxes and items with it - they don't exist
   *  anywhere else. */
  deleteUnit(id: string): void {
    const remaining = db.units.filter((u) => u.id !== id)
    commit({
      ...db,
      units: remaining.length > 0 ? remaining : [starterUnit(newId('unit'))],
      containers: db.containers.filter((c) => c.unitId !== id),
      items: db.items.filter((i) => i.unitId !== id),
    })
  },

  // ---- container types ---------------------------------------------------
  addContainerType(input: Omit<ContainerType, 'id' | 'ownerId'>): ContainerType {
    const type: ContainerType = { ...input, id: newId('ct'), ownerId: OWNER_LOCAL }
    commit({ ...db, containerTypes: [...db.containerTypes, type] })
    return type
  },

  updateContainerType(id: string, patch: Partial<ContainerType>): void {
    commit({ ...db, containerTypes: replaceIn(db.containerTypes, id, patch) })
  },

  /** Built-ins are kept so existing placements never dangle. Custom types can
   *  go, but only once nothing is using them. */
  deleteContainerType(id: string): { ok: boolean; reason?: string } {
    const type = db.containerTypes.find((t) => t.id === id)
    if (!type) return { ok: false, reason: 'Not found.' }
    if (type.builtIn) return { ok: false, reason: 'Built-in sizes can be edited but not deleted.' }
    const inUse = db.containers.filter((c) => c.typeId === id).length
    if (inUse > 0) return { ok: false, reason: `${inUse} placed box(es) still use this size.` }
    commit({ ...db, containerTypes: db.containerTypes.filter((t) => t.id !== id) })
    return { ok: true }
  },

  // ---- containers --------------------------------------------------------
  addContainer(input: Omit<Container, 'id' | 'ownerId'>): Container {
    const container: Container = { ...input, id: newId('box'), ownerId: OWNER_LOCAL }
    commit({ ...db, containers: [...db.containers, container] })
    return container
  },

  updateContainer(id: string, patch: Partial<Container>): void {
    commit({ ...db, containers: replaceIn(db.containers, id, patch) })
  },

  moveContainer(id: string, x: number, y: number, z?: number): void {
    const patch: Partial<Container> = { x, y }
    if (z !== undefined) patch.z = z
    commit({ ...db, containers: replaceIn(db.containers, id, patch) })
  },

  rotateContainer(id: string): void {
    const container = db.containers.find((c) => c.id === id)
    if (!container) return
    const rotation: Rotation = container.rotation === 0 ? 90 : 0
    commit({ ...db, containers: replaceIn(db.containers, id, { rotation }) })
  },

  /** Items inside a deleted box become loose rather than vanishing - losing
   *  inventory is worse than an unplaced item. */
  deleteContainer(id: string): void {
    commit({
      ...db,
      containers: db.containers.filter((c) => c.id !== id),
      items: db.items.map((i) => (i.containerId === id ? { ...i, containerId: null } : i)),
    })
  },

  // ---- items -------------------------------------------------------------
  addItem(input: Omit<Item, 'id' | 'ownerId'>): Item {
    const item: Item = { ...input, id: newId('item'), ownerId: OWNER_LOCAL }
    commit({ ...db, items: [...db.items, item] })
    return item
  },

  updateItem(id: string, patch: Partial<Item>): void {
    commit({ ...db, items: replaceIn(db.items, id, patch) })
  },

  deleteItem(id: string): void {
    commit({ ...db, items: db.items.filter((i) => i.id !== id) })
  },

  moveItem(id: string, containerId: string | null, unitId?: string): void {
    const patch: Partial<Item> = { containerId }
    if (unitId) patch.unitId = unitId
    commit({ ...db, items: replaceIn(db.items, id, patch) })
  },

  // ---- whole database ----------------------------------------------------
  replaceDatabase(next: Database): void {
    commit(migrate(next))
  },

  reset(): void {
    adapter.clear()
    commit(emptyDatabase())
  },
}
