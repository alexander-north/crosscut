import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { axes } from '../design'
import { partFrame, type Design, type Part, type Point, type View } from '../model'
import { format, ticks } from '../units'
import { camera, normal, type Plane, type XY } from './camera'
import { boxes, type Projected } from './geometry'
import { contactTargets } from './contact'
import {
  extend,
  handleOffset,
  pencilSnap,
  resizeSnap,
  rectangle,
  sketchDesign,
  surface,
  type Face,
} from './sketchGeometry'

type Draft = { start: Point }
type Preview = { point: Point; board?: Part; snapped?: boolean }

export function useSketch(
  design: Design,
  apply: (d: Design, id: string) => void,
  report: (s: string) => void,
) {
  const [enabled, set] = useState(false)
  const [draft, begin] = useState<Draft>()
  const [preview, show] = useState<Preview>()
  const gesture = useRef(0)
  function cancel() {
    gesture.current++
    begin(undefined)
    show(undefined)
  }
  function toggle() {
    cancel()
    set(!enabled)
  }
  useEffect(cancel, [design])
  function finish(board: Part) {
    try {
      apply(sketchDesign(design, board), board.id)
      cancel()
    } catch (e) {
      report((e as Error).message)
    }
  }
  return { enabled, draft, preview, design, begin, show, finish, toggle, cancel, gesture }
}
export type SketchState = ReturnType<typeof useSketch>

type Props = {
  sketch: SketchState
  view: View
  selected?: Part
  visible: Projected[]
  hidden?: Part[]
  magnetic?: boolean
  x: (v: number) => number
  y: (v: number) => number
  scale: number
  w: number
  h: number
}
type Pull = { face: Face; direction: XY; targets?: Projected[] }
type Press = { at: XY; pull?: Pull; start: Point; pointer: number; first: boolean; gesture: number }

export function Sketch({ sketch, view, selected, visible, hidden, magnetic, x, y, scale, w, h }: Props) {
  const { design, draft, preview } = sketch
  const { unit } = design
  const { project } = camera(view)
  const grid = useId()
  const press = useRef<Press | null>(null)
  const spacing = scale / ticks(unit)
  const step = spacing * Math.max(1, 2 ** Math.ceil(Math.log2(12 / spacing)))
  const screen = (p: Point) => {
    const q = project(p)
    return { x: x(q.x), y: y(q.y) }
  }
  function local(e: PointerEvent<SVGGElement>) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse())
  }
  function point(p: XY, plane: Plane, start?: Point) {
    const a = normal[plane]
    const { point: q, snapped, spans } = pencilSnap(
      plane,
      { x: (p.x - x(0)) / scale, y: (p.y - y(0)) / scale },
      unit,
      scale,
      magnetic ? visible : [],
      start,
    )
    if (!start)
      for (let i = visible.length - 1; i >= 0; i--) {
        const part = visible[i].part
        if (part.kind !== 'board' && !snapped) continue
        const depth = surface(part, plane, q)
        if (depth !== undefined) {
          q[a] = depth
          break
        }
      }
    return { point: q, snapped, spans }
  }
  function down(e: PointerEvent<SVGGElement>, pull?: Pull) {
    if (e.button !== 0 || !e.isPrimary || e.shiftKey) return
    e.stopPropagation()
    const at = local(e)
    const hit = !pull && !draft && view !== 'Three-quarter' ? point(at, view) : undefined
    const start = draft?.start ?? hit?.point ?? pull?.face.part
    if (!start) return
    if (pull && magnetic) {
      const independent = new Set(
        contactTargets(
          pull.face.part,
          visible.map((o) => o.part),
          hidden,
        ).map((t) => t.part.id),
      )
      pull.targets = visible.filter((o) => independent.has(o.part.id))
    }
    press.current = { at, pull, start, pointer: e.pointerId, first: !draft, gesture: sketch.gesture.current }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (hit) {
      sketch.begin({ start })
      sketch.show(hit)
    }
  }
  function update(e: PointerEvent<SVGGElement>, end = false) {
    const d = press.current
    if (!d && !sketch.enabled) return
    if (d && d.gesture !== sketch.gesture.current) {
      press.current = null
      return
    }
    if (d && d.pointer !== e.pointerId) return
    const at = local(e)
    if (end) press.current = null
    if (d?.pull) {
      const { direction: v, face } = d.pull
      const raw = ((at.x - d.at.x) * v.x + (at.y - d.at.y) * v.y) / (scale * (v.x * v.x + v.y * v.y))
      const { amount, snapped } = resizeSnap(
        face,
        raw,
        unit,
        scale * Math.hypot(v.x, v.y),
        d.pull.targets ?? [],
      )
      const board = extend(face, amount)
      if (!amount || Math.min(board.length, board.width, board.thickness) <= 0) return sketch.show(undefined)
      if (end) return sketch.finish(board)
      const frame = partFrame(board)
      const point = { ...frame.center }
      for (const a of axes) point[a] += (frame.basis[face.axis][a] * face.sign * frame.base[face.axis]) / 2
      return sketch.show({ point, board, snapped })
    }
    if (view === 'Three-quarter') return
    const start = d?.start ?? draft?.start
    const { point: q, snapped, spans } = point(at, view, start)
    const board = start && rectangle(design, view, start, q, spans, magnetic ? visible : [])
    if (end && d && board && (!d.first || Math.hypot(at.x - d.at.x, at.y - d.at.y) >= 3))
      return sketch.finish(board)
    sketch.show({ point: q, board, snapped })
  }
  const marker = preview && screen(preview.point)
  const first = draft && screen(draft.start)
  const board = preview?.board
  const label = board
    ? [board.length, board.width, board.thickness].map((n) => format(n, unit)).join(' × ')
    : ''
  const frame = selected?.kind === 'board' && partFrame(selected)
  const plane = sketch.enabled && view !== 'Three-quarter'
  return (
    <g className="sketch" pointerEvents="none">
      {plane && (
        <>
          <pattern id={grid} width={step} height={step} x={x(0)} y={y(0)} patternUnits="userSpaceOnUse">
            <path d={`M0 ${step}V0H${step}`} stroke="#087b71" strokeOpacity=".23" fill="none" />
          </pattern>
          <rect width={w} height={h} fill={`url(#${grid})`} />
        </>
      )}
      <g
        pointerEvents="all"
        className={plane ? 'pencil-plane' : undefined}
        onPointerDown={(e) => down(e)}
        onPointerMove={(e) => update(e)}
        onPointerUp={(e) => {
          if (press.current) update(e, true)
        }}
        onPointerCancel={() => {
          press.current = null
          sketch.cancel()
        }}
        onLostPointerCapture={() => {
          if (press.current) {
            press.current = null
            sketch.cancel()
          }
        }}
        onPointerLeave={() => {
          if (!press.current) sketch.show(undefined)
        }}
      >
        {plane && <rect width={w} height={h} fill="transparent" />}
        {!draft &&
          selected &&
          frame &&
          axes.flatMap((axis) => {
            const v = project(frame.basis[axis])
            const length = Math.hypot(v.x, v.y)
            if (length < 1e-6) return []
            const center = screen(frame.center)
            return [-1, 1].map((sign) => {
              const direction = { x: v.x * sign, y: v.y * sign }
              const distance = (frame.base[axis] * scale) / 2 + handleOffset / length
              return (
                <circle
                  key={axis + sign}
                  data-face={axis + sign}
                  r="5"
                  cx={center.x + direction.x * distance}
                  cy={center.y + direction.y * distance}
                  fill="#087b71"
                  stroke="white"
                  strokeWidth="2"
                  style={{ cursor: 'grab', touchAction: 'none' }}
                  onPointerDown={(e) => down(e, { direction, face: { part: selected, axis, sign } })}
                >
                  <title>Drag to extend {selected.name}</title>
                </circle>
              )
            })
          })}
      </g>
      {board &&
        boxes([board], view)[0].faces.map((f) => (
          <polygon
            key={f.axis}
            points={f.points.map((p) => x(p.x) + ',' + y(p.y)).join(' ')}
            stroke="#087b71"
            strokeWidth="2"
            fill="#0da997"
            fillOpacity=".18"
          />
        ))}
      {first && <circle cx={first.x} cy={first.y} r="4" fill="#087b71" />}
      {marker && (
        <circle
          cx={marker.x}
          cy={marker.y}
          r={preview.snapped ? 6 : 4}
          stroke="#087b71"
          strokeWidth="2"
          fill={preview.snapped ? '#ffca60' : 'white'}
        />
      )}
      {label && (
        <text
          x={w / 2}
          y="16"
          textAnchor="middle"
          fontSize="12"
          fill="#07594e"
          stroke="white"
          strokeWidth="4"
          paintOrder="stroke"
        >
          {label}
        </text>
      )}
    </g>
  )
}
