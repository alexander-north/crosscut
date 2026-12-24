import { axes, resolve } from '../design'
import {
  partFrame,
  isAngled,
  size,
  type Axis,
  type Design,
  type Part,
  type Point,
  type Unit,
  type View,
} from '../model'
import { newBoard } from '../parts'
import { snap, ticks } from '../units'
import { camera, normal, type Plane, type XY } from './camera'
import type { Projected } from './geometry'

// Measured in screen pixels so zooming in gives finer control.
const magnetRadius = 8
export const handleOffset = 11

// Invert the orthographic projection. Only visible coordinates are quantized.
export function pencilPoint(view: Plane, p: XY, unit: Unit, depth = 0): Point {
  const { right, down } = camera(view)
  const point = { x: 0, y: 0, z: 0 }
  for (const a of axes) point[a] = a === normal[view] ? depth : snap(right[a] * p.x + down[a] * p.y, unit)
  return point
}

// Snap to the projected edges, including rotated faces. Corners win over
// nearby edges. Keep the free coordinate on the grid along a straight edge.
export function pencilSnap(
  view: Plane,
  cursor: XY,
  unit: Unit,
  scale: number,
  objects: Projected[],
  start?: Point,
) {
  const point = pencilPoint(view, cursor, unit, start?.[normal[view]])
  const { right, down, project } = camera(view)
  const grid = project(point)
  let corner: XY | undefined, edge: XY | undefined
  let alongEdge: keyof XY | undefined
  let vertexDistance = magnetRadius / scale,
    edgeDistance = vertexDistance
  for (let i = objects.length - 1; i >= 0; i--) {
    const item = objects[i]
    for (const { points } of item.faces)
      for (let j = 0; j < points.length; j++) {
        const p = points[j],
          q = points[(j + 1) % points.length]
        const dx = cursor.x - p.x,
          dy = cursor.y - p.y
        const distance = Math.hypot(dx, dy)
        if (distance < vertexDistance) {
          corner = p
          vertexDistance = distance
        }
        const u = q.x - p.x,
          v = q.y - p.y
        const t = (dx * u + dy * v) / (u * u + v * v)
        if (!(t >= 0 && t <= 1)) continue
        const gap = Math.hypot(dx - t * u, dy - t * v)
        if (gap >= edgeDistance) continue
        edgeDistance = gap
        alongEdge = !v ? 'x' : !u ? 'y' : undefined
        const along = !v ? (grid.x - p.x) / u : !u ? (grid.y - p.y) / v : t
        const k = Math.min(1, Math.max(0, along))
        edge = { x: p.x + k * u, y: p.y + k * v }
      }
  }
  let match = corner ?? edge
  const spans: Partial<Point> = {}
  // The opposite corner can line up with an edge beyond its endpoint,
  // or repeat a board's span even when the two origins are offset.
  if (start && !corner) {
    const origin = project(start)
    for (const axis of ['x', 'y'] as const) {
      if (edge && axis !== alongEdge) continue
      const delta = cursor[axis] - origin[axis]
      if (!delta) continue
      const world = axes.find((a) => (axis === 'x' ? right : down)[a] !== 0)!
      let gap = magnetRadius / scale
      for (const item of objects) {
        if (item.part.kind !== 'board') continue
        const [lo, hi] = axis === 'x' ? [item.left, item.right] : [item.top, item.bottom]
        const span = size(item.part)[world]
        const equal = origin[axis] + Math.sign(delta) * span
        for (const target of [equal, lo, hi]) {
          const distance = Math.abs(cursor[axis] - target)
          if (distance >= gap || (target - origin[axis]) * Math.sign(delta) < 1e-6) continue
          gap = distance
          match ??= { ...grid }
          match[axis] = target
          // Preserve the original cut value for exact parts-list grouping.
          spans[world] = target === equal ? span : undefined
        }
      }
    }
  }
  if (match) for (const a of axes) if (a !== normal[view]) point[a] = right[a] * match.x + down[a] * match.y
  return { point, snapped: !!match, spans }
}

// Intersect the sight line with the oriented box in its local frame.
export function surface(part: Part, view: Plane, point: Point) {
  const { center, base, basis } = partFrame(part)
  const { eye } = camera(view)
  let near = Infinity,
    far = -Infinity
  for (const a of axes) {
    const d = eye.dot(basis[a])
    const offset = axes.reduce((n, b) => n + (point[b] - center[b]) * basis[a][b], 0)
    if (Math.abs(d) < 1e-10) {
      if (Math.abs(offset) > base[a] / 2 + 1e-9) return
    } else {
      const mid = -offset / d,
        radius = base[a] / 2 / Math.abs(d)
      near = Math.min(near, mid + radius)
      far = Math.max(far, mid - radius)
    }
  }
  const a = normal[view]
  if (near >= far - 1e-9) return point[a] + eye[a] * near
}

export function rectangle(
  design: Design,
  view: Plane,
  start: Point,
  end: Point,
  spans: Partial<Point> = {},
  surfaces: Projected[] = [],
): Part | undefined {
  const a = normal[view]
  const orientation = ({ x: 'zyx', y: 'xzy', z: 'xyz' } as const)[a]
  const [u, v] = orientation.split('') as Axis[]
  const length = spans[u] ?? Math.abs(end[u] - start[u]),
    width = spans[v] ?? Math.abs(end[v] - start[v])
  if (length < 1e-6 || width < 1e-6) return
  const thickness = 1 / ticks(design.unit)
  const part = { ...newBoard(design.parts, undefined, design.unit), orientation, length, width, thickness }
  part[u] = Math.min(start[u], end[u])
  part[v] = Math.min(start[v], end[v])
  const front = camera(view).eye[a] > 0
  part[a] = start[a] - (front ? 0 : thickness)
  // Drawing outward from an edge should give the new board bearing area.
  // Drawing over a face still stacks it on the near side of the board.
  for (let i = surfaces.length - 1; i >= 0; i--) {
    const { part: base, max } = surfaces[i]
    if (base.kind !== 'board' || isAngled(base)) continue
    const overlapU = Math.min(part[u] + length, max[u]) - Math.max(part[u], base[u])
    const overlapV = Math.min(part[v] + width, max[v]) - Math.max(part[v], base[v])
    if (Math.min(overlapU, overlapV) < -1e-9 || Math.max(overlapU, overlapV) <= 1e-9) continue
    const face = front ? max[a] : base[a]
    if (Math.abs(start[a] - face) > 1e-9) continue
    if (Math.min(overlapU, overlapV) <= 1e-9) part[a] = front ? face - thickness : face
    break
  }
  return part
}

export type Face = { part: Part; axis: Axis; sign: number }

// Compare face positions along the actual direction of travel. This also
// works when the board's orientation swaps length and width or it is turned.
export function resizeSnap(face: Face, raw: number, unit: Unit, pixelsPerInch: number, targets: Projected[]) {
  const { part, axis, sign } = face
  const { basis, base, center } = partFrame(part)
  let amount = snap(raw, unit)
  // Allow either the moving face or its offset handle to reach the target.
  let gap = (handleOffset + 1) / pixelsPerInch
  let snapped = false
  if (Math.abs(raw) * pixelsPerInch < 1e-6) return { amount: 0, snapped }
  for (const target of targets) {
    if (target.part.id === part.id) continue
    const distances = target.corners.map(
      (corner) =>
        sign * axes.reduce((sum, a) => sum + (corner[a] - center[a]) * basis[axis][a], 0) - base[axis] / 2,
    )
    for (const delta of [Math.min(...distances), Math.max(...distances)]) {
      const d = Math.abs(delta - raw)
      if (d >= gap || base[axis] + delta < 1e-6) continue
      gap = d
      amount = Math.abs(delta) < 1e-10 ? 0 : delta
      snapped = true
    }
  }
  return { amount, snapped }
}

// Change one cut dimension, keeping the opposite face fixed. Anchors use
// fractions of the world envelope, so their offsets also depend on its span.
export function extend({ part, axis, sign }: Face, amount: number): Part {
  const key = (['length', 'width', 'thickness'] as const)[part.orientation.indexOf(axis)]
  const next = { ...part, [key]: part[key] + amount, anchors: { ...part.anchors } }
  const frame = partFrame(part),
    after = size(next)
  for (const a of axes) {
    const delta = after[a] - frame.size[a]
    const shift = (frame.basis[axis][a] * sign * amount - delta) / 2
    next[a] += shift
    const link = next.anchors[a]
    if (link) next.anchors[a] = { ...link, offset: link.offset + shift + delta * link.from }
  }
  return next
}

export function sketchDesign(design: Design, board: Part) {
  const parts = design.parts.some((p) => p.id === board.id)
    ? design.parts.map((p) => (p.id === board.id ? board : p))
    : [...design.parts, board]
  return resolve({ ...design, parts })
}
