import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Container } from './types'
import { GRID, boxOf, checkFit } from './lib/geometry'
import { matchedContainerIds, searchItems } from './lib/search'
import { actions, useDatabase } from './data/store'
import { FloorPlan } from './components/FloorPlan'
import { IsoPlan } from './components/IsoPlan'
import { Inspector } from './components/Inspector'
import { Palette } from './components/Palette'
import { SearchPanel } from './components/SearchPanel'
import { InventoryTab } from './components/InventoryTab'
import { SizesTab } from './components/SizesTab'
import { UnitsTab } from './components/UnitsTab'
import { DataTab } from './components/DataTab'

type Tab = 'map' | 'inventory' | 'sizes' | 'units' | 'data'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'sizes', label: 'Box sizes' },
  { id: 'units', label: 'Units' },
  { id: 'data', label: 'Backup' },
]

export default function App() {
  const db = useDatabase()
  const [tab, setTab] = useState<Tab>('map')
  const [activeUnitId, setActiveUnitId] = useState<string>(() => db.units[0]?.id ?? '')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 3D reads stacks at a glance; top-down is better for precise placement,
  // because nothing can hide behind anything else.
  const [view, setView] = useState<'iso' | 'top'>('iso')
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  // Deleting the open unit (or loading a backup) can strand activeUnitId.
  const unit = db.units.find((u) => u.id === activeUnitId) ?? db.units[0]
  useEffect(() => {
    if (unit && unit.id !== activeUnitId) setActiveUnitId(unit.id)
  }, [unit, activeUnitId])

  const typesById = useMemo(
    () => new Map(db.containerTypes.map((t) => [t.id, t])),
    [db.containerTypes],
  )

  const containers = useMemo(
    () => db.containers.filter((c) => c.unitId === unit?.id),
    [db.containers, unit?.id],
  )

  const unitItems = useMemo(() => db.items.filter((i) => i.unitId === unit?.id), [db.items, unit?.id])

  const allBoxes = useMemo(
    () => containers.map((c) => ({ id: c.id, box: boxOf(c, typesById.get(c.typeId)) })),
    [containers, typesById],
  )

  const itemCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of unitItems) {
      if (!item.containerId) continue
      counts.set(item.containerId, (counts.get(item.containerId) ?? 0) + 1)
    }
    return counts
  }, [unitItems])

  const hits = useMemo(() => searchItems(db, query), [db, query])
  const searching = query.trim().length > 0
  /** Boxes in the open unit holding a hit - the ones the map lights up. */
  const matchedIds = useMemo(
    () => (unit ? matchedContainerIds(hits, unit.id) : new Set<string>()),
    [hits, unit],
  )

  const warn = useCallback((message: string) => {
    setToast(message)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const selected = containers.find((c) => c.id === selectedId) ?? null

  /** Arrow-key nudging, rotation and delete for the selected box. */
  useEffect(() => {
    if (tab !== 'map' || !selected || !unit) return

    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing) return

      const step = event.shiftKey ? 6 : GRID
      const patch: Partial<Container> = {}

      switch (event.key) {
        case 'ArrowLeft':
          patch.x = selected.x - step
          break
        case 'ArrowRight':
          patch.x = selected.x + step
          break
        case 'ArrowUp':
          patch.y = selected.y - step
          break
        case 'ArrowDown':
          patch.y = selected.y + step
          break
        case 'r':
        case 'R':
          patch.rotation = selected.rotation === 0 ? 90 : 0
          break
        case 'Delete':
        case 'Backspace':
          event.preventDefault()
          actions.deleteContainer(selected.id)
          setSelectedId(null)
          return
        case 'Escape':
          setSelectedId(null)
          return
        default:
          return
      }

      event.preventDefault()
      const next = { ...selected, ...patch }
      const problems = checkFit(boxOf(next, typesById.get(next.typeId)), next.id, unit, allBoxes)
      if (problems.length > 0) {
        warn(problems.map((p) => p.message).join(' · '))
        return
      }
      actions.updateContainer(selected.id, patch)
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tab, selected, unit, allBoxes, typesById, warn])

  if (!unit) return <div className="app-shell">Loading…</div>

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">▦</span>
          <span>Storage Optimizer</span>
        </div>

        <select
          className="unit-picker"
          value={unit.id}
          onChange={(event) => {
            setActiveUnitId(event.target.value)
            setSelectedId(null)
          }}
          aria-label="Active storage unit"
        >
          {db.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        <div className="search-wrap">
          <input
            className="search-input"
            value={query}
            placeholder="Find an item across every unit…"
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search items"
          />
          <SearchPanel
            query={query}
            hits={hits}
            activeUnitId={unit?.id ?? ''}
            onClose={() => setQuery('')}
            onGoTo={(hit) => {
              setActiveUnitId(hit.unit.id)
              setSelectedId(hit.container?.id ?? null)
              setTab('map')
              setQuery('')
            }}
          />
        </div>

        <nav className="tabs">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              className={tab === entry.id ? 'is-active' : ''}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </nav>
      </header>

      {tab === 'map' && (
        <main className="map-layout">
          <Palette
            unit={unit}
            types={db.containerTypes}
            containers={containers}
            typesById={typesById}
            allBoxes={allBoxes}
            onAdded={setSelectedId}
            onWarn={warn}
          />

          <div className="canvas-wrap">
            <div className="view-toggle" role="group" aria-label="Map view">
              <button
                className={view === 'iso' ? 'is-active' : ''}
                onClick={() => setView('iso')}
                title="Isometric — see stack heights"
              >
                3D
              </button>
              <button
                className={view === 'top' ? 'is-active' : ''}
                onClick={() => setView('top')}
                title="Top-down — nothing hides behind anything"
              >
                Top
              </button>
            </div>

            {view === 'iso' ? (
              <IsoPlan
                unit={unit}
                containers={containers}
                typesById={typesById}
                selectedId={selectedId}
                itemCounts={itemCounts}
                onSelect={setSelectedId}
                onMove={(id, x, y, z) => actions.moveContainer(id, x, y, z)}
                onRejectedMove={warn}
                matchedIds={matchedIds}
                searching={searching}
              />
            ) : (
              <FloorPlan
                unit={unit}
                containers={containers}
                typesById={typesById}
                selectedId={selectedId}
                itemCounts={itemCounts}
                onSelect={setSelectedId}
                onMove={(id, x, y, z) => actions.moveContainer(id, x, y, z)}
                onRejectedMove={warn}
                matchedIds={matchedIds}
                searching={searching}
              />
            )}
          </div>

          <Inspector
            unit={unit}
            container={selected}
            types={db.containerTypes}
            items={unitItems}
            containers={containers}
            allBoxes={allBoxes}
            onDeleted={() => setSelectedId(null)}
            onSelect={setSelectedId}
            onWarn={warn}
          />
        </main>
      )}

      {tab === 'inventory' && (
        <main className="tab-layout">
          <InventoryTab
            unit={unit}
            items={unitItems}
            containers={containers}
            typesById={typesById}
            onFocusContainer={(id) => {
              setSelectedId(id)
              setTab('map')
            }}
          />
        </main>
      )}

      {tab === 'sizes' && (
        <main className="tab-layout">
          <SizesTab types={db.containerTypes} containers={db.containers} onWarn={warn} />
        </main>
      )}

      {tab === 'units' && (
        <main className="tab-layout">
          <UnitsTab
            units={db.units}
            containers={db.containers}
            items={db.items}
            activeUnitId={unit.id}
            onSelectUnit={(id) => {
              setActiveUnitId(id)
              setSelectedId(null)
              setTab('map')
            }}
          />
        </main>
      )}

      {tab === 'data' && (
        <main className="tab-layout">
          <DataTab db={db} onWarn={warn} />
        </main>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
