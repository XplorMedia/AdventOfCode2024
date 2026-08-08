import { useState } from 'react'
import type { Container, ContainerType } from '../types'
import { formatCubicFeet } from '../lib/measure'
import { volumeCubicFeet } from '../lib/geometry'
import { COLOR_CHOICES } from '../data/presets'
import { actions } from '../data/store'
import { LengthInput } from './LengthInput'

interface Props {
  types: ContainerType[]
  containers: Container[]
  onWarn: (message: string) => void
}

/** Manage the library of box/bin sizes. Built-ins are editable but permanent. */
export function SizesTab({ types, containers, onWarn }: Props) {
  const [draft, setDraft] = useState({
    name: '',
    width: 18,
    depth: 18,
    height: 16,
    color: COLOR_CHOICES[0],
  })

  const usageCount = (typeId: string) => containers.filter((c) => c.typeId === typeId).length

  const create = () => {
    const name = draft.name.trim()
    if (!name) return
    actions.addContainerType({ ...draft, name })
    setDraft({ name: '', width: 18, depth: 18, height: 16, color: COLOR_CHOICES[0] })
  }

  return (
    <div className="tab-body">
      <section className="card">
        <h2>New box size</h2>
        <p className="muted small">
          Measure the outside of the box. Widths and depths are what get packed against each other,
          so round up rather than down.
        </p>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Name</span>
            <input
              value={draft.name}
              placeholder="e.g. Blue lidded tote"
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <LengthInput
            label="Width"
            value={draft.width}
            onChange={(width) => setDraft({ ...draft, width })}
            min={0.5}
            hint={false}
          />
          <LengthInput
            label="Depth"
            value={draft.depth}
            onChange={(depth) => setDraft({ ...draft, depth })}
            min={0.5}
            hint={false}
          />
          <LengthInput
            label="Height"
            value={draft.height}
            onChange={(height) => setDraft({ ...draft, height })}
            min={0.5}
            hint={false}
          />
        </div>
        <div className="color-row">
          {COLOR_CHOICES.map((color) => (
            <button
              key={color}
              className={`color-dot ${draft.color === color ? 'is-active' : ''}`}
              style={{ background: color }}
              onClick={() => setDraft({ ...draft, color })}
              aria-label={`Use color ${color}`}
            />
          ))}
          <button className="primary" onClick={create} disabled={!draft.name.trim()}>
            Add size
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Box sizes</h2>
        <table className="grid-table">
          <thead>
            <tr>
              <th />
              <th>Name</th>
              <th>Width</th>
              <th>Depth</th>
              <th>Height</th>
              <th>Volume</th>
              <th>In use</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {types.map((type) => (
              <tr key={type.id}>
                <td>
                  <span className="swatch small" style={{ background: type.color }} />
                </td>
                <td>
                  <input
                    value={type.name}
                    onChange={(event) =>
                      actions.updateContainerType(type.id, { name: event.target.value })
                    }
                    aria-label={`Name of ${type.name}`}
                  />
                </td>
                <td>
                  <LengthInput
                    label=""
                    value={type.width}
                    onChange={(width) => actions.updateContainerType(type.id, { width })}
                    min={0.5}
                    hint={false}
                  />
                </td>
                <td>
                  <LengthInput
                    label=""
                    value={type.depth}
                    onChange={(depth) => actions.updateContainerType(type.id, { depth })}
                    min={0.5}
                    hint={false}
                  />
                </td>
                <td>
                  <LengthInput
                    label=""
                    value={type.height}
                    onChange={(height) => actions.updateContainerType(type.id, { height })}
                    min={0.5}
                    hint={false}
                  />
                </td>
                <td className="muted small">
                  {formatCubicFeet(
                    volumeCubicFeet({ w: type.width, d: type.depth, h: type.height }),
                  )}
                </td>
                <td className="muted small">{usageCount(type.id)}</td>
                <td>
                  <button
                    className="icon-button"
                    onClick={() => {
                      const result = actions.deleteContainerType(type.id)
                      if (!result.ok && result.reason) onWarn(result.reason)
                    }}
                    aria-label={`Delete ${type.name}`}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Editing a size moves every box already placed at that size — check the map afterwards for
          new overlaps.
        </p>
      </section>
    </div>
  )
}
