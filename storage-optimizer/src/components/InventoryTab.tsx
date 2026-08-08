import { useMemo, useState } from 'react'
import type { Container, ContainerType, Item, StorageUnit } from '../types'
import { describeLocation } from '../lib/search'
import { actions } from '../data/store'

interface Props {
  unit: StorageUnit
  items: Item[]
  containers: Container[]
  typesById: Map<string, ContainerType>
  onFocusContainer: (id: string) => void
}

/** Flat list of everything in the unit, grouped by the box it lives in. */
export function InventoryTab({ unit, items, containers, typesById, onFocusContainer }: Props) {
  const [filter, setFilter] = useState('')
  const [newName, setNewName] = useState('')

  const groups = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    const visible = needle
      ? items.filter(
          (item) =>
            item.name.toLowerCase().includes(needle) ||
            item.tags.some((tag) => tag.toLowerCase().includes(needle)),
        )
      : items

    const byContainer = new Map<string, Item[]>()
    for (const item of visible) {
      const key = item.containerId ?? '__loose__'
      const bucket = byContainer.get(key)
      if (bucket) bucket.push(item)
      else byContainer.set(key, [item])
    }
    return byContainer
  }, [items, filter])

  const looseItems = groups.get('__loose__') ?? []

  const boxLabel = (container: Container) =>
    container.label || typesById.get(container.typeId)?.name || 'Box'

  return (
    <div className="tab-body">
      <section className="card">
        <div className="field-row">
          <label className="field grow">
            <span className="field-label">Filter</span>
            <input
              value={filter}
              placeholder="Name or tag"
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          <label className="field grow">
            <span className="field-label">Add a loose item</span>
            <input
              value={newName}
              placeholder="Item not in a box yet"
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || !newName.trim()) return
                actions.addItem({
                  unitId: unit.id,
                  containerId: null,
                  name: newName.trim(),
                  quantity: 1,
                  tags: [],
                  notes: '',
                })
                setNewName('')
              }}
            />
          </label>
        </div>
        <p className="muted small">
          {items.length} item{items.length === 1 ? '' : 's'} in {unit.name} across{' '}
          {containers.length} box{containers.length === 1 ? '' : 'es'}.
        </p>
      </section>

      {looseItems.length > 0 && (
        <section className="card">
          <h2>Not in a box yet</h2>
          <ItemRows
            items={looseItems}
            containers={containers}
            boxLabel={boxLabel}
          />
        </section>
      )}

      {containers.map((container) => {
        const contents = groups.get(container.id) ?? []
        if (filter.trim() && contents.length === 0) return null
        const location = describeLocation(unit, container, typesById.get(container.typeId) ?? null)
        return (
          <section className="card" key={container.id}>
            <div className="card-head">
              <h2>
                <span
                  className="swatch small"
                  style={{ background: typesById.get(container.typeId)?.color ?? '#6f7683' }}
                />
                {boxLabel(container)}
              </h2>
              <button className="link-button" onClick={() => onFocusContainer(container.id)}>
                Show on map
              </button>
            </div>
            <p className="muted small">
              {location.zone} · {location.level} · {location.detail}
            </p>
            {contents.length > 0 ? (
              <ItemRows
                items={contents}
                containers={containers}
                boxLabel={boxLabel}
              />
            ) : (
              <p className="muted small">Empty.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function ItemRows({
  items,
  containers,
  boxLabel,
}: {
  items: Item[]
  containers: Container[]
  boxLabel: (container: Container) => string
}) {
  return (
    <ul className="item-list">
      {items.map((item) => (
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
          <select
            className="item-move"
            value={item.containerId ?? ''}
            onChange={(event) => actions.moveItem(item.id, event.target.value || null)}
            aria-label={`Move ${item.name}`}
          >
            <option value="">— loose —</option>
            {containers.map((container) => (
              <option key={container.id} value={container.id}>
                {boxLabel(container)}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            onClick={() => actions.deleteItem(item.id)}
            aria-label={`Delete ${item.name}`}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}
