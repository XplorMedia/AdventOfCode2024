import { useMemo, useState } from 'react'
import type { Box3, Container, ContainerType, Item, StorageUnit } from '../types'
import { boxOf, checkFit, dimensionsOf, footprintOf, restingHeight, volumeCubicFeet } from '../lib/geometry'
import { formatCubicFeet, formatDimensions, formatInches } from '../lib/measure'
import { describeLocation } from '../lib/search'
import { actions } from '../data/store'
import { LengthInput } from './LengthInput'

interface Props {
  unit: StorageUnit
  container: Container | null
  types: ContainerType[]
  items: Item[]
  allBoxes: Array<{ id: string; box: Box3 }>
  onDeleted: () => void
  onWarn: (message: string) => void
}

export function Inspector({ unit, container, types, items, allBoxes, onDeleted, onWarn }: Props) {
  const [newItemName, setNewItemName] = useState('')
  const [newItemTags, setNewItemTags] = useState('')

  const type = useMemo(
    () => (container ? types.find((t) => t.id === container.typeId) ?? null : null),
    [container, types],
  )

  if (!container) {
    return (
      <aside className="inspector inspector-empty">
        <h2>Nothing selected</h2>
        <p>
          Click a box on the map to see what's inside it, or add one from the sizes list on the
          left.
        </p>
        <ul className="shortcut-list">
          <li>
            <kbd>drag</kbd> move a box (snaps to ½")
          </li>
          <li>
            <kbd>←↑→↓</kbd> nudge ½" · <kbd>shift</kbd> nudge 6"
          </li>
          <li>
            <kbd>R</kbd> rotate 90° · <kbd>Del</kbd> remove
          </li>
        </ul>
      </aside>
    )
  }

  const dims = dimensionsOf(container, type ?? undefined)
  const box = boxOf(container, type ?? undefined)
  const location = describeLocation(unit, container, type)
  const boxItems = items.filter((i) => i.containerId === container.id)
  const others = allBoxes.filter((b) => b.id !== container.id)
  const supported = container.z === 0 || restingHeight(footprintOf(container, type ?? undefined), others) === container.z

  /** Apply a placement change only if it stays legal, so the panel can't put a
   *  box through a wall when dragging can't. */
  const tryPlace = (patch: Partial<Container>) => {
    const next: Container = { ...container, ...patch }
    const candidate = boxOf(next, type ?? undefined)
    const problems = checkFit(candidate, container.id, unit, allBoxes)
    if (problems.length > 0) {
      onWarn(problems.map((p) => p.message).join(' · '))
      return
    }
    actions.updateContainer(container.id, patch)
  }

  const addItem = () => {
    const name = newItemName.trim()
    if (!name) return
    actions.addItem({
      unitId: unit.id,
      containerId: container.id,
      name,
      quantity: 1,
      tags: newItemTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      notes: '',
    })
    setNewItemName('')
    setNewItemTags('')
  }

  return (
    <aside className="inspector">
      <header className="inspector-head">
        <input
          className="inspector-title"
          value={container.label ?? ''}
          placeholder={type?.name ?? 'Box'}
          onChange={(event) => actions.updateContainer(container.id, { label: event.target.value })}
          aria-label="Box label"
        />
        <div className="swatch" style={{ background: type?.color ?? '#6f7683' }} />
      </header>

      <p className="location-line">
        <strong>{location.zone}</strong> · {location.level}
        <br />
        <span className="muted">{location.detail}</span>
      </p>
      {!supported && (
        <p className="warn-line">
          ⚠ Floating — nothing underneath supports this at {formatInches(container.z)}.
        </p>
      )}

      <section className="panel-section">
        <h3>Size</h3>
        <select
          value={container.typeId}
          onChange={(event) => {
            const nextType = types.find((t) => t.id === event.target.value)
            if (!nextType) return
            // Switching size clears per-box overrides; the preset wins.
            tryPlace({ typeId: nextType.id, width: undefined, depth: undefined, height: undefined })
          }}
          aria-label="Box size"
        >
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} — {formatDimensions(t.width, t.depth, t.height)}
            </option>
          ))}
        </select>
        <p className="muted small">
          {formatDimensions(dims.width, dims.depth, dims.height)} ·{' '}
          {formatCubicFeet(volumeCubicFeet({ w: dims.width, d: dims.depth, h: dims.height }))}
        </p>
      </section>

      <section className="panel-section">
        <h3>Position</h3>
        <div className="field-row">
          <LengthInput
            label="From left wall"
            value={container.x}
            onChange={(x) => tryPlace({ x })}
            hint={false}
          />
          <LengthInput
            label="From back wall"
            value={container.y}
            onChange={(y) => tryPlace({ y })}
            hint={false}
          />
          <LengthInput
            label="Height off floor"
            value={container.z}
            onChange={(z) => tryPlace({ z })}
            hint={false}
          />
        </div>
        <div className="button-row">
          <button onClick={() => tryPlace({ rotation: container.rotation === 0 ? 90 : 0 })}>
            Rotate 90°
          </button>
          <button onClick={() => tryPlace({ z: 0 })} disabled={container.z === 0}>
            Drop to floor
          </button>
          <button
            onClick={() => {
              const z = restingHeight(footprintOf(container, type ?? undefined), others)
              tryPlace({ z })
            }}
          >
            Rest on stack
          </button>
        </div>
        <p className="muted small">
          Occupies {formatInches(box.w)} × {formatInches(box.d)} of floor, top edge at{' '}
          {formatInches(box.z + box.h)}.
        </p>
      </section>

      <section className="panel-section">
        <h3>
          Contents <span className="count-pill">{boxItems.length}</span>
        </h3>

        <div className="add-item">
          <input
            value={newItemName}
            placeholder="What's in here?"
            onChange={(event) => setNewItemName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addItem()
            }}
            aria-label="New item name"
          />
          <input
            value={newItemTags}
            placeholder="tags, comma separated"
            onChange={(event) => setNewItemTags(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addItem()
            }}
            aria-label="New item tags"
          />
          <button onClick={addItem} disabled={!newItemName.trim()}>
            Add
          </button>
        </div>

        <ul className="item-list">
          {boxItems.map((item) => (
            <li key={item.id}>
              <input
                className="item-name"
                value={item.name}
                onChange={(event) => actions.updateItem(item.id, { name: event.target.value })}
                aria-label={`Name of ${item.name}`}
              />
              <input
                className="item-qty"
                type="number"
                min={1}
                value={item.quantity}
                onChange={(event) =>
                  actions.updateItem(item.id, { quantity: Math.max(1, Number(event.target.value) || 1) })
                }
                aria-label={`Quantity of ${item.name}`}
              />
              <button
                className="icon-button"
                onClick={() => actions.deleteItem(item.id)}
                aria-label={`Delete ${item.name}`}
              >
                ×
              </button>
              {item.tags.length > 0 && (
                <div className="tag-row">
                  {item.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
          {boxItems.length === 0 && <li className="muted small">Empty. Add what's inside above.</li>}
        </ul>
      </section>

      <button
        className="danger"
        onClick={() => {
          actions.deleteContainer(container.id)
          onDeleted()
        }}
      >
        Remove this box from the unit
      </button>
      <p className="muted small">Its {boxItems.length} item(s) stay in the unit as loose items.</p>
    </aside>
  )
}

export type { Props as InspectorProps }
