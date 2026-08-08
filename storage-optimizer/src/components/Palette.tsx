import type { Box3, Container, ContainerType, StorageUnit } from '../types'
import { boxOf, findFreeSpot, floorUsage, volumeCubicFeet } from '../lib/geometry'
import { formatCubicFeet, formatDimensions } from '../lib/measure'
import { actions } from '../data/store'

interface Props {
  unit: StorageUnit
  types: ContainerType[]
  containers: Container[]
  typesById: Map<string, ContainerType>
  allBoxes: Array<{ id: string; box: Box3 }>
  onAdded: (id: string) => void
  onWarn: (message: string) => void
}

/** Left rail: capacity readout plus one-click placement of a stock box size. */
export function Palette({ unit, types, containers, typesById, allBoxes, onAdded, onWarn }: Props) {
  const usedVolume = containers.reduce((sum, container) => {
    const box = boxOf(container, typesById.get(container.typeId))
    return sum + volumeCubicFeet(box)
  }, 0)
  const unitVolume = volumeCubicFeet({ w: unit.width, d: unit.depth, h: unit.height })
  const floorPct = Math.round(floorUsage(unit, allBoxes.map((b) => b.box)) * 100)

  const addBox = (type: ContainerType) => {
    const spot = findFreeSpot(unit, type, allBoxes)
    if (spot.z + type.height > unit.height) {
      onWarn(`No room left for a ${type.name} — the unit is packed to the ceiling.`)
      return
    }
    const created = actions.addContainer({
      unitId: unit.id,
      typeId: type.id,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      rotation: 0,
    })
    onAdded(created.id)
  }

  return (
    <aside className="palette">
      <section className="panel-section">
        <h3>{unit.name}</h3>
        <p className="muted small">
          {formatDimensions(unit.width, unit.depth, unit.height)} ·{' '}
          {formatCubicFeet(unitVolume)}
        </p>
        <div className="meter" role="img" aria-label={`${floorPct} percent of floor used`}>
          <div className="meter-fill" style={{ width: `${Math.min(100, floorPct)}%` }} />
        </div>
        <p className="muted small">
          {floorPct}% of the floor covered · {containers.length} box
          {containers.length === 1 ? '' : 'es'} · {formatCubicFeet(usedVolume)} packed
        </p>
      </section>

      <section className="panel-section">
        <h3>Add a box</h3>
        <p className="muted small">Drops into the first free spot, then drag it where it goes.</p>
        <ul className="type-list">
          {types.map((type) => (
            <li key={type.id}>
              <button className="type-button" onClick={() => addBox(type)}>
                <span className="swatch small" style={{ background: type.color }} />
                <span className="type-name">{type.name}</span>
                <span className="type-dims">
                  {formatDimensions(type.width, type.depth, type.height)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
