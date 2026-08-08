import { useState } from 'react'
import type { Container, Item, StorageUnit } from '../types'
import { formatCubicFeet, formatDimensions } from '../lib/measure'
import { volumeCubicFeet } from '../lib/geometry'
import { actions } from '../data/store'
import { LengthInput } from './LengthInput'

interface Props {
  units: StorageUnit[]
  containers: Container[]
  items: Item[]
  activeUnitId: string
  onSelectUnit: (id: string) => void
}

/** Common rented sizes, in feet, offered as one-click starting points. */
const COMMON_SIZES: Array<{ label: string; w: number; d: number; h: number }> = [
  { label: "5' × 5'", w: 5, d: 5, h: 8 },
  { label: "5' × 10'", w: 5, d: 10, h: 8 },
  { label: "10' × 10'", w: 10, d: 10, h: 8 },
  { label: "10' × 15'", w: 10, d: 15, h: 8 },
  { label: "10' × 20'", w: 10, d: 20, h: 8 },
  { label: "10' × 30'", w: 10, d: 30, h: 8 },
]

export function UnitsTab({ units, containers, items, activeUnitId, onSelectUnit }: Props) {
  const [newName, setNewName] = useState('')

  const createUnit = (width: number, depth: number, height: number) => {
    const name = newName.trim() || `Unit ${String.fromCharCode(65 + units.length)}`
    const unit = actions.addUnit({ name, width, depth, height, notes: '' })
    setNewName('')
    onSelectUnit(unit.id)
  }

  return (
    <div className="tab-body">
      <section className="card">
        <h2>New unit</h2>
        <div className="field-row">
          <label className="field grow">
            <span className="field-label">Name</span>
            <input
              value={newName}
              placeholder="e.g. StorQuest #214"
              onChange={(event) => setNewName(event.target.value)}
            />
          </label>
        </div>
        <p className="muted small">Pick a common size, then fine-tune the exact dimensions below.</p>
        <div className="button-row wrap">
          {COMMON_SIZES.map((size) => (
            <button key={size.label} onClick={() => createUnit(size.w * 12, size.d * 12, size.h * 12)}>
              {size.label}
            </button>
          ))}
          <button className="primary" onClick={() => createUnit(120, 120, 96)}>
            Custom
          </button>
        </div>
      </section>

      {units.map((unit) => {
        const unitContainers = containers.filter((c) => c.unitId === unit.id)
        const unitItems = items.filter((i) => i.unitId === unit.id)
        return (
          <section className={`card ${unit.id === activeUnitId ? 'is-active' : ''}`} key={unit.id}>
            <div className="card-head">
              <h2>
                <input
                  className="inline-title"
                  value={unit.name}
                  onChange={(event) => actions.updateUnit(unit.id, { name: event.target.value })}
                  aria-label={`Name of ${unit.name}`}
                />
              </h2>
              <div className="button-row">
                {unit.id !== activeUnitId && (
                  <button className="link-button" onClick={() => onSelectUnit(unit.id)}>
                    Open
                  </button>
                )}
                <button
                  className="link-button danger-text"
                  onClick={() => {
                    const message =
                      `Delete ${unit.name}? This removes ${unitContainers.length} box(es) ` +
                      `and ${unitItems.length} item(s) permanently.`
                    if (window.confirm(message)) actions.deleteUnit(unit.id)
                  }}
                >
                  Delete
                </button>
              </div>
            </div>

            <div className="field-row">
              <LengthInput
                label="Width (left to right)"
                value={unit.width}
                onChange={(width) => actions.updateUnit(unit.id, { width })}
                min={12}
                hint={false}
              />
              <LengthInput
                label="Depth (door to back)"
                value={unit.depth}
                onChange={(depth) => actions.updateUnit(unit.id, { depth })}
                min={12}
                hint={false}
              />
              <LengthInput
                label="Ceiling height"
                value={unit.height}
                onChange={(height) => actions.updateUnit(unit.id, { height })}
                min={12}
                hint={false}
              />
              <label className="field grow">
                <span className="field-label">Facility / notes</span>
                <input
                  value={unit.notes ?? ''}
                  placeholder="Gate code, aisle, access hours…"
                  onChange={(event) => actions.updateUnit(unit.id, { notes: event.target.value })}
                />
              </label>
            </div>

            <p className="muted small">
              {formatDimensions(unit.width, unit.depth, unit.height)} ·{' '}
              {formatCubicFeet(volumeCubicFeet({ w: unit.width, d: unit.depth, h: unit.height }))} ·{' '}
              {unitContainers.length} box{unitContainers.length === 1 ? '' : 'es'} ·{' '}
              {unitItems.length} item{unitItems.length === 1 ? '' : 's'}
            </p>
            <p className="muted small">
              Shrinking a unit can leave boxes outside the new walls — they stay put and the map
              shows them past the edge until you move them.
            </p>
          </section>
        )
      })}
    </div>
  )
}
