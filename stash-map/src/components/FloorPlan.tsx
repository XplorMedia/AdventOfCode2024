import { useCallback, useMemo, useRef, useState } from 'react'
import type { Box3, Container, ContainerType, StorageUnit } from '../types'
import { boxOf, checkFit, clamp, footprintOf, restingHeight, snap } from '../lib/geometry'
import { formatInches } from '../lib/measure'

/** Blank space around the unit for the ruler gutters, in inches. */
const MARGIN = 14

/**
 * Rough width of one character as a fraction of font size. Measured against the
 * bold system sans, which runs wider than the usual 0.55 rule of thumb. This is
 * only a sizing hint - the clip path below is what actually guarantees no spill.
 */
const CHAR_RATIO = 0.62

/**
 * Shrink then truncate a label so it stays inside its box. A 12" box is only
 * ~12 SVG units wide, so a long name would otherwise spill across neighbours.
 */
function fitText(text: string, boxWidth: number, base: number, min: number) {
  const available = boxWidth * 0.9
  const naturalWidth = text.length * base * CHAR_RATIO
  const size = naturalWidth > available ? Math.max(min, available / (text.length * CHAR_RATIO)) : base
  const maxChars = Math.max(1, Math.floor(available / (size * CHAR_RATIO)))
  return {
    text: text.length > maxChars ? `${text.slice(0, Math.max(1, maxChars - 1))}…` : text,
    size,
  }
}

interface Props {
  unit: StorageUnit
  containers: Container[]
  typesById: Map<string, ContainerType>
  selectedId: string | null
  itemCounts: Map<string, number>
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number, z: number) => void
  onRejectedMove: (message: string) => void
}

interface DragState {
  id: string
  /** Offset from the box's own origin to where the pointer grabbed it. */
  grabDx: number
  grabDy: number
  x: number
  y: number
  valid: boolean
}

export function FloorPlan({
  unit,
  containers,
  typesById,
  selectedId,
  itemCounts,
  onSelect,
  onMove,
  onRejectedMove,
}: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  /** Every placed box, resolved to world-space geometry once per render. */
  const placed = useMemo(
    () =>
      containers.map((container) => ({
        container,
        type: typesById.get(container.typeId),
        box: boxOf(container, typesById.get(container.typeId)),
      })),
    [containers, typesById],
  )

  const boxesById = useMemo(
    () => placed.map((p) => ({ id: p.container.id, box: p.box })),
    [placed],
  )

  /** Convert a pointer event to unit coordinates (inches from the back-left). */
  const toUnitSpace = useCallback((event: React.PointerEvent): { x: number; y: number } | null => {
    const svg = svgRef.current
    if (!svg) return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const local = point.matrixTransform(ctm.inverse())
    return { x: local.x - MARGIN, y: local.y - MARGIN }
  }, [])

  const handlePointerDown = (event: React.PointerEvent, container: Container) => {
    event.stopPropagation()
    const point = toUnitSpace(event)
    if (!point) return
    ;(event.target as Element).setPointerCapture(event.pointerId)
    onSelect(container.id)
    setDrag({
      id: container.id,
      grabDx: point.x - container.x,
      grabDy: point.y - container.y,
      x: container.x,
      y: container.y,
      valid: true,
    })
  }

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!drag) return
    const point = toUnitSpace(event)
    if (!point) return

    const entry = placed.find((p) => p.container.id === drag.id)
    if (!entry) return

    const fp = footprintOf(entry.container, entry.type)
    // Snap first, then clamp to the walls, so a box shoved into a corner still
    // lands on the grid instead of at some fractional wall offset.
    const x = clamp(snap(point.x - drag.grabDx), 0, Math.max(0, unit.width - fp.w))
    const y = clamp(snap(point.y - drag.grabDy), 0, Math.max(0, unit.depth - fp.d))

    const candidateFootprint = { ...fp, x, y }
    const z = restingHeight(candidateFootprint, boxesById, drag.id)
    const candidate: Box3 = { ...candidateFootprint, z, h: entry.box.h }
    const valid = checkFit(candidate, drag.id, unit, boxesById).length === 0

    setDrag({ ...drag, x, y, valid })
  }

  const handlePointerUp = () => {
    if (!drag) return
    const entry = placed.find((p) => p.container.id === drag.id)
    if (!entry) {
      setDrag(null)
      return
    }

    const fp = footprintOf(entry.container, entry.type)
    const candidateFootprint = { ...fp, x: drag.x, y: drag.y }
    const z = restingHeight(candidateFootprint, boxesById, drag.id)
    const candidate: Box3 = { ...candidateFootprint, z, h: entry.box.h }
    const problems = checkFit(candidate, drag.id, unit, boxesById)

    if (problems.length === 0) {
      onMove(drag.id, drag.x, drag.y, z)
    } else {
      onRejectedMove(problems.map((p) => p.message).join(' · '))
    }
    setDrag(null)
  }

  const viewWidth = unit.width + MARGIN * 2
  const viewHeight = unit.depth + MARGIN * 2

  // Draw stacked boxes last so they sit visually on top of what supports them.
  const drawOrder = [...placed].sort((a, b) => a.box.z - b.box.z)

  return (
    <svg
      ref={svgRef}
      className="floorplan"
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerDown={() => onSelect(null)}
      role="application"
      aria-label={`Floor plan of ${unit.name}`}
    >
      <g transform={`translate(${MARGIN} ${MARGIN})`}>
        <FloorGrid unit={unit} />

        {drawOrder.map(({ container, type, box }) => {
          const isDragging = drag?.id === container.id
          const fp = footprintOf(container, type)
          const x = isDragging ? drag.x : fp.x
          const y = isDragging ? drag.y : fp.y
          const label = container.label || type?.name || 'Box'
          const count = itemCounts.get(container.id) ?? 0
          const floating = box.z > 0 && restingHeight({ ...fp, x, y }, boxesById, container.id) !== box.z

          return (
            <g
              key={container.id}
              className={[
                'box',
                selectedId === container.id ? 'is-selected' : '',
                isDragging ? 'is-dragging' : '',
                isDragging && !drag.valid ? 'is-invalid' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              transform={`translate(${x} ${y})`}
              onPointerDown={(event) => handlePointerDown(event, container)}
            >
              <rect
                width={fp.w}
                height={fp.d}
                rx={1.5}
                fill={type?.color ?? '#6f7683'}
                fillOpacity={box.z > 0 ? 0.95 : 0.82}
              />
              {box.z > 0 && <rect width={fp.w} height={fp.d} rx={1.5} className="box-stacked-hatch" />}
              <rect width={fp.w} height={fp.d} rx={1.5} className="box-outline" />

              {(() => {
                const title = fitText(label, fp.w, 4.2, 2.2)
                const subText =
                  (count > 0 ? `${count} item${count === 1 ? '' : 's'}` : 'empty') +
                  (box.z > 0 ? ` · ${formatInches(box.z)} up` : '')
                const sub = fitText(subText, fp.w, 3.4, 2)
                const roomForSub = fp.d >= 10
                const clipId = `clip-${container.id}`
                return (
                  <g clipPath={`url(#${clipId})`}>
                    <defs>
                      <clipPath id={clipId}>
                        <rect width={fp.w} height={fp.d} rx={1.5} />
                      </clipPath>
                    </defs>
                    <text
                      className="box-label"
                      x={fp.w / 2}
                      y={fp.d / 2 + (roomForSub ? -1 : 1.4)}
                      style={{ fontSize: title.size }}
                    >
                      {title.text}
                    </text>
                    {roomForSub && (
                      <text
                        className="box-sub"
                        x={fp.w / 2}
                        y={fp.d / 2 + 4.5}
                        style={{ fontSize: sub.size }}
                      >
                        {sub.text}
                      </text>
                    )}
                  </g>
                )
              })()}
              {floating && fp.d >= 14 && (
                <text className="box-warn" x={fp.w / 2} y={fp.d - 2.5}>
                  ⚠ unsupported
                </text>
              )}
            </g>
          )
        })}
      </g>

      <Rulers unit={unit} />
    </svg>
  )
}

/** Floor, walls, door opening, and a 6" reference grid (snapping is finer). */
function FloorGrid({ unit }: { unit: StorageUnit }) {
  const minor: number[] = []
  const major: number[] = []
  for (let x = 0; x <= unit.width; x += 6) (x % 12 === 0 ? major : minor).push(x)

  const minorY: number[] = []
  const majorY: number[] = []
  for (let y = 0; y <= unit.depth; y += 6) (y % 12 === 0 ? majorY : minorY).push(y)

  return (
    <g>
      <rect width={unit.width} height={unit.depth} className="floor" />
      {minor.map((x) => (
        <line key={`mn${x}`} x1={x} y1={0} x2={x} y2={unit.depth} className="grid-minor" />
      ))}
      {minorY.map((y) => (
        <line key={`mny${y}`} x1={0} y1={y} x2={unit.width} y2={y} className="grid-minor" />
      ))}
      {major.map((x) => (
        <line key={`mj${x}`} x1={x} y1={0} x2={x} y2={unit.depth} className="grid-major" />
      ))}
      {majorY.map((y) => (
        <line key={`mjy${y}`} x1={0} y1={y} x2={unit.width} y2={y} className="grid-major" />
      ))}
      <rect width={unit.width} height={unit.depth} className="walls" />
      {/* The roll-up door is the front edge, y = depth. */}
      <line x1={0} y1={unit.depth} x2={unit.width} y2={unit.depth} className="door" />
      <text className="edge-label" x={unit.width / 2} y={unit.depth - 3}>
        DOOR
      </text>
    </g>
  )
}

/** Foot markings down the top and left gutters. */
function Rulers({ unit }: { unit: StorageUnit }) {
  const ticksX: number[] = []
  for (let x = 0; x <= unit.width; x += 12) ticksX.push(x)
  const ticksY: number[] = []
  for (let y = 0; y <= unit.depth; y += 12) ticksY.push(y)

  return (
    <g className="ruler">
      {ticksX.map((x) => (
        <text key={`rx${x}`} x={MARGIN + x} y={MARGIN - 4} textAnchor="middle">
          {x / 12}
        </text>
      ))}
      {ticksY.map((y) => (
        <text key={`ry${y}`} x={MARGIN - 4} y={MARGIN + y + 2} textAnchor="end">
          {y / 12}
        </text>
      ))}
      <text x={2} y={8} className="ruler-unit">
        ft
      </text>
    </g>
  )
}
