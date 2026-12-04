import { useCallback, useMemo, useRef, useState } from 'react'
import type { Box3, Container, ContainerType, PlacedBox, StorageUnit } from '../types'
import { boxOf, checkFit, clamp, footprintOf, restingHeight, snap } from '../lib/geometry'
import {
  COS30,
  cuboidFaces,
  depthSort,
  footprintPolygon,
  polygon,
  project,
  screenCoverage,
  shadeColor,
  unproject,
} from '../lib/iso'
import { formatInches } from '../lib/measure'
import { fitText } from '../lib/text'

/** Blank space around the projected unit, in inches. */
const PAD = 16

interface Props {
  unit: StorageUnit
  containers: Container[]
  typesById: Map<string, ContainerType>
  selectedId: string | null
  itemCounts: Map<string, number>
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number, z: number) => void
  onRejectedMove: (message: string) => void
  /** Boxes holding a search hit. Empty set with searching=true means no matches here. */
  matchedIds: Set<string>
  searching: boolean
}

interface DragState {
  id: string
  /** Offset from the box origin to where the pointer grabbed it, on the floor plane. */
  grabDx: number
  grabDy: number
  x: number
  y: number
  z: number
  valid: boolean
}

export function IsoPlan({
  unit,
  containers,
  typesById,
  selectedId,
  itemCounts,
  onSelect,
  onMove,
  onRejectedMove,
  matchedIds,
  searching,
}: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  const placed = useMemo(
    () =>
      containers.map((container) => {
        const type = typesById.get(container.typeId)
        return { container, type, box: boxOf(container, type) }
      }),
    [containers, typesById],
  )

  const allBoxes: PlacedBox[] = useMemo(
    () => placed.map((p) => ({ id: p.container.id, box: p.box })),
    [placed],
  )

  /** Where the pointer is on the floor plane, in unit inches. */
  const pointerOnFloor = useCallback((event: React.PointerEvent) => {
    const svg = svgRef.current
    if (!svg) return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const local = point.matrixTransform(ctm.inverse())
    return unproject(local.x, local.y, 0)
  }, [])

  /**
   * Every box under the pointer, front-most first. A tall box in front can hide
   * a shorter one completely, so hit-testing can't stop at the top hit.
   */
  const boxesUnderPointer = (clientX: number, clientY: number): string[] => {
    const ids: string[] = []
    for (const element of document.elementsFromPoint(clientX, clientY)) {
      const group = element.closest?.('g.iso-box') as SVGGElement | null
      const id = group?.dataset.boxId
      if (id && !ids.includes(id)) ids.push(id)
    }
    return ids
  }

  /**
   * Clicking the same spot again steps to the next box back, so anything buried
   * behind a wardrobe box is still reachable. Moving the pointer somewhere else
   * resets to the front-most box, so ordinary clicking stays predictable.
   */
  const pickTarget = (event: React.PointerEvent, fallbackId: string): string => {
    const stack = boxesUnderPointer(event.clientX, event.clientY)
    const previous = lastPointRef.current
    lastPointRef.current = { x: event.clientX, y: event.clientY }
    if (stack.length === 0) return fallbackId

    const sameSpot =
      previous && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 6
    if (!sameSpot || !selectedId) return stack[0]

    const index = stack.indexOf(selectedId)
    return index === -1 ? stack[0] : stack[(index + 1) % stack.length]
  }

  const handlePointerDown = (event: React.PointerEvent, hitContainer: Container) => {
    event.stopPropagation()
    const floor = pointerOnFloor(event)
    if (!floor) return

    const targetId = pickTarget(event, hitContainer.id)
    const container = containers.find((c) => c.id === targetId) ?? hitContainer
    ;(event.target as Element).setPointerCapture(event.pointerId)
    onSelect(container.id)
    setDrag({
      id: container.id,
      // Grabbing a raised box lands the floor point well behind it, since a
      // raised point shares its screen position with a further-away floor point.
      // This constant offset absorbs that, so the box doesn't jump on first move.
      grabDx: floor.x - container.x,
      grabDy: floor.y - container.y,
      x: container.x,
      y: container.y,
      z: container.z,
      valid: true,
    })
  }

  const resolveDrag = (event: React.PointerEvent, state: DragState) => {
    const floor = pointerOnFloor(event)
    const entry = placed.find((p) => p.container.id === state.id)
    if (!floor || !entry) return null

    const fp = footprintOf(entry.container, entry.type)
    const x = clamp(snap(floor.x - state.grabDx), 0, Math.max(0, unit.width - fp.w))
    const y = clamp(snap(floor.y - state.grabDy), 0, Math.max(0, unit.depth - fp.d))
    const z = restingHeight({ ...fp, x, y }, allBoxes, state.id)
    const candidate: Box3 = { x, y, w: fp.w, d: fp.d, z, h: entry.box.h }
    return { x, y, z, candidate, problems: checkFit(candidate, state.id, unit, allBoxes) }
  }

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!drag) return
    const result = resolveDrag(event, drag)
    if (!result) return
    setDrag({ ...drag, x: result.x, y: result.y, z: result.z, valid: result.problems.length === 0 })
  }

  const handlePointerUp = (event: React.PointerEvent) => {
    if (!drag) return
    const result = resolveDrag(event, drag)
    if (result) {
      if (result.problems.length === 0) onMove(drag.id, result.x, result.y, result.z)
      else onRejectedMove(result.problems.map((p) => p.message).join(' · '))
    }
    setDrag(null)
  }

  /** Boxes positioned for this frame, with the dragged one following the pointer. */
  const frame = useMemo(
    () =>
      placed.map((entry) => {
        if (drag?.id !== entry.container.id) return entry
        return { ...entry, box: { ...entry.box, x: drag.x, y: drag.y, z: drag.z } }
      }),
    [placed, drag],
  )

  const ordered = useMemo(
    () => depthSort(frame.map((entry) => ({ id: entry.container.id, box: entry.box, entry }))),
    [frame],
  )

  /**
   * Isometric's cost is occlusion: a box in front can completely hide the one
   * you selected. Anything painted after the selection that covers a real share
   * of it gets faded, so the selection stays visible.
   *
   * The threshold matters - a bare bounding-box touch fades boxes clear across
   * the unit that aren't actually in the way, which is worse than the occlusion.
   */
  const faded = useMemo(() => {
    const dimmed = new Set<string>()
    if (!selectedId) return dimmed
    const index = ordered.findIndex((o) => o.id === selectedId)
    if (index === -1) return dimmed
    const target = ordered[index].box
    for (let i = index + 1; i < ordered.length; i += 1) {
      if (screenCoverage(target, ordered[i].box) > 0.12) dimmed.add(ordered[i].id)
    }
    return dimmed
  }, [ordered, selectedId])

  const view = useMemo(() => {
    const { width: w, depth: d, height: h } = unit
    const corners = [
      project(0, 0, 0),
      project(w, 0, 0),
      project(0, d, 0),
      project(w, d, 0),
      project(0, 0, h),
      project(w, 0, h),
      project(0, d, h),
      project(w, d, h),
    ]
    const minX = Math.min(...corners.map((c) => c.sx)) - PAD
    const maxX = Math.max(...corners.map((c) => c.sx)) + PAD
    const minY = Math.min(...corners.map((c) => c.sy)) - PAD
    const maxY = Math.max(...corners.map((c) => c.sy)) + PAD
    return { minX, minY, width: maxX - minX, height: maxY - minY }
  }, [unit])

  const selectedEntry = ordered.find((o) => o.id === selectedId)

  return (
    <svg
      ref={svgRef}
      className="isoplan"
      viewBox={`${view.minX} ${view.minY} ${view.width} ${view.height}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerDown={() => onSelect(null)}
      role="application"
      aria-label={`Isometric view of ${unit.name}`}
    >
      <UnitShell unit={unit} />

      {/* Shadow on the floor under the selected box, so its height reads at a glance. */}
      {selectedEntry && selectedEntry.box.z > 0 && (
        <g className="iso-shadow-group">
          <polygon className="iso-shadow" points={footprintPolygon(selectedEntry.box)} />
          {dropLines(selectedEntry.box).map((line, i) => (
            <line key={i} className="iso-droplines" {...line} />
          ))}
        </g>
      )}

      {ordered.map(({ id, box, entry }) => {
        const isDragging = drag?.id === id
        const color = entry.type?.color ?? '#6f7683'
        const label = entry.container.label || entry.type?.name || 'Box'
        const count = itemCounts.get(id) ?? 0

        // The top face spans (w + d) * cos30 across its centre line, but it's a
        // diamond - every row above or below that line is narrower. Budgeting a
        // fraction of the full diagonal keeps a label clear of the tapered corners.
        const topWidth = (box.w + box.d) * COS30 * 0.72
        const title = fitText(label, topWidth, 5, 2.4)
        const sub = fitText(
          count > 0 ? `${count} item${count === 1 ? '' : 's'}` : 'empty',
          topWidth,
          3.6,
          2,
        )
        const centre = project(box.x + box.w / 2, box.y + box.d / 2, box.z + box.h)
        const roomForSub = Math.min(box.w, box.d) >= 10
        const faces = cuboidFaces(box)

        return (
          <g
            key={id}
            data-box-id={id}
            className={[
              'iso-box',
              selectedId === id ? 'is-selected' : '',
              searching && matchedIds.has(id) ? 'is-search-hit' : '',
              searching && !matchedIds.has(id) ? 'is-search-miss' : '',
              isDragging ? 'is-dragging' : '',
              isDragging && !drag.valid ? 'is-invalid' : '',
              faded.has(id) ? 'is-faded' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onPointerDown={(event) => handlePointerDown(event, entry.container)}
          >
            {faces.map((face) => (
              <polygon
                key={face.key}
                className={`iso-face iso-face-${face.key}`}
                points={polygon(face.points)}
                fill={shadeColor(color, face.shade)}
              />
            ))}

            {/* The top face is a diamond, so its usable width varies by row -
                clipping guarantees a label never spills past the edge. */}
            <defs>
              <clipPath id={`isoclip-${id}`}>
                <polygon points={polygon(faces[0].points)} />
              </clipPath>
            </defs>

            <g className="iso-label" pointerEvents="none" clipPath={`url(#isoclip-${id})`}>
              <text
                x={centre.sx}
                y={centre.sy + (roomForSub ? -0.5 : 1.5)}
                style={{ fontSize: title.size }}
                className="iso-title"
              >
                {title.text}
              </text>
              {roomForSub && (
                <text
                  x={centre.sx}
                  y={centre.sy + 4.5}
                  style={{ fontSize: sub.size }}
                  className="iso-sub"
                >
                  {sub.text}
                </text>
              )}
            </g>
          </g>
        )
      })}

      {/* Selection silhouette, painted last so it shows through anything in front. */}
      {selectedEntry && (
        <g className="iso-selection" pointerEvents="none">
          {cuboidFaces(selectedEntry.box).map((face) => (
            <polygon key={face.key} points={polygon(face.points)} />
          ))}
          {selectedEntry.box.z > 0 && (
            <text
              className="iso-height-tag"
              x={project(selectedEntry.box.x, selectedEntry.box.y, selectedEntry.box.z).sx}
              y={project(selectedEntry.box.x, selectedEntry.box.y, selectedEntry.box.z).sy + 5}
            >
              {formatInches(selectedEntry.box.z)} up
            </text>
          )}
        </g>
      )}
    </svg>
  )
}

/** Vertical guides from a raised box's base corners down to the floor. */
function dropLines(box: Box3) {
  const corners: Array<[number, number]> = [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x + box.w, box.y + box.d],
    [box.x, box.y + box.d],
  ]
  return corners.map(([cx, cy]) => {
    const top = project(cx, cy, box.z)
    const floor = project(cx, cy, 0)
    return { x1: top.sx, y1: top.sy, x2: floor.sx, y2: floor.sy }
  })
}

/** Floor, the two far walls, a foot grid, the door edge and a height ruler. */
function UnitShell({ unit }: { unit: StorageUnit }) {
  const { width: w, depth: d, height: h } = unit

  const gridX: number[] = []
  for (let x = 12; x < w; x += 12) gridX.push(x)
  const gridY: number[] = []
  for (let y = 12; y < d; y += 12) gridY.push(y)
  const heightTicks: number[] = []
  for (let z = 12; z <= h; z += 12) heightTicks.push(z)

  const floor = polygon([project(0, 0, 0), project(w, 0, 0), project(w, d, 0), project(0, d, 0)])
  const backWall = polygon([project(0, 0, 0), project(w, 0, 0), project(w, 0, h), project(0, 0, h)])
  const leftWall = polygon([project(0, 0, 0), project(0, d, 0), project(0, d, h), project(0, 0, h)])

  const doorStart = project(0, d, 0)
  const doorEnd = project(w, d, 0)
  const doorMid = project(w / 2, d, 0)

  return (
    <g className="iso-shell" pointerEvents="none">
      <polygon className="iso-wall" points={backWall} />
      <polygon className="iso-wall" points={leftWall} />
      <polygon className="iso-floor" points={floor} />

      {gridX.map((x) => {
        const a = project(x, 0, 0)
        const b = project(x, d, 0)
        return <line key={`gx${x}`} className="iso-grid" x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} />
      })}
      {gridY.map((y) => {
        const a = project(0, y, 0)
        const b = project(w, y, 0)
        return <line key={`gy${y}`} className="iso-grid" x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} />
      })}

      <polygon className="iso-floor-outline" points={floor} />

      <line
        className="iso-door"
        x1={doorStart.sx}
        y1={doorStart.sy}
        x2={doorEnd.sx}
        y2={doorEnd.sy}
      />
      <text className="iso-door-label" x={doorMid.sx} y={doorMid.sy + 8}>
        DOOR
      </text>

      {/* Height ruler up the far corner - the reference for reading stack heights. */}
      <line
        className="iso-corner"
        x1={project(0, 0, 0).sx}
        y1={project(0, 0, 0).sy}
        x2={project(0, 0, h).sx}
        y2={project(0, 0, h).sy}
      />
      {heightTicks.map((z) => {
        const at = project(0, 0, z)
        return (
          <g key={`h${z}`}>
            <line className="iso-tick" x1={at.sx - 2.5} y1={at.sy} x2={at.sx} y2={at.sy} />
            <text className="iso-tick-label" x={at.sx - 4} y={at.sy + 1.8}>
              {z / 12}′
            </text>
          </g>
        )
      })}
    </g>
  )
}
