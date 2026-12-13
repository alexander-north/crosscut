import { Vector3 } from 'three'
import { partFrame, type Axis, type Part, type Point, type Unit, type View } from '../model'
import { snap } from '../units'
import { hardwareGeometry } from '../hardware/geometry'
import { camera, type XY } from './camera'
export { camera, type XY } from './camera'

export const axes: Axis[] = ['x', 'y', 'z']

export function snapCoordinate(value: number, unit: Unit) {
  return snap(value,unit) || 0
}

// Snap absolute coordinates only where the pointer has moved. Preserve
// off-grid values on the hidden axis and during a single-axis drag.
export function dragged(origin: Point, view: View, unit: Unit, dx: number, dy: number): Point {
  const {right, down} = camera(view)
  const position = { x:origin.x, y:origin.y, z:origin.z }
  if (view !== 'Three-quarter') for (const a of axes) {
    const delta = right[a]*dx + down[a]*dy
    if (delta !== 0) {
      const value = origin[a]+delta
      position[a] = snapCoordinate(value,unit)
    }
  }
  return position
}

export function bounds(points: XY[]) {
  const x = points.map(p => p.x), y = points.map(p => p.y)
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }
}

export function boxes(parts: Part[], view: View) {
  const { eye, project } = camera(view)
  const items = parts.map(part => {
    const { center, transform, base, basis, size:s } = partFrame(part)
    const max = { x: part.x + s.x, y: part.y + s.y, z: part.z + s.z }
    // Index each corner by the high/low bit of its local x, y and z.
    const bits = { x:1, y:2, z:4 }
    const corners = Array.from({length:8}, (_,i) => transform({
      x:i & bits.x ? base.x : 0, y:i & bits.y ? base.y : 0, z:i & bits.z ? base.z : 0,
    }))
    const projected = corners.map(project)
    const faces = axes.flatMap(axis => {
      const facing = eye.dot(basis[axis])
      if (Math.abs(facing) < 1e-12) return []
      const [u,v] = axes.filter(a => a !== axis)
      const start = facing > 0 ? bits[axis] : 0
      const points = [0,bits[u],bits[u]+bits[v],bits[v]].map(i => projected[start+i])
      return [{ axis, points }]
    })
    return { part, view, max, center, corners, basis, base, faces, ...bounds(projected) }
  })

  // For disjoint solids sharing a sight line, a separating plane orders
  // the two boxes. Center depth alone fails for unequal board lengths.
  const ordered: typeof items = []
  const seen = new Set<typeof items[number]>()
  type Item = typeof items[number]
  const behind = (b: Item, front: Item) => {
    // Fast path for the common case where world-aligned boxes separate.
    for (const a of axes) {
      if (!eye[a]) continue
      if (b.max[a] <= front.part[a] + 1e-9) return eye[a] > 0
      if (front.max[a] <= b.part[a] + 1e-9) return eye[a] < 0
    }
    if (!b.part.rotation?.length && !front.part.rotation?.length) return false
    // For overlapping envelopes, test the six oriented face normals and
    // nine edge cross products. The first separating plane that faces the
    // camera fixes the order at all shared pixels of two disjoint boxes.
    const delta = new Vector3().subVectors(front.center,b.center)
    const n = new Vector3()
    function radius(item: Item) {
      return axes.reduce((r,a) => r+Math.abs(n.dot(item.basis[a]))*item.base[a]/2, 0)
    }
    function separation() {
      const facing = eye.dot(n)
      if (Math.abs(facing) < 1e-12) return
      const distance = delta.dot(n)
      if (Math.abs(distance) >= radius(b)+radius(front)-1e-9) return facing*distance > 0
    }
    for (const item of [b,front]) for (const a of axes) {
      n.copy(item.basis[a])
      const result = separation()
      if (result !== undefined) return result
    }
    for (const a of axes) for (const c of axes) {
      n.crossVectors(b.basis[a],front.basis[c])
      if (n.lengthSq() < 1e-24) continue
      n.normalize()
      const result = separation()
      if (result !== undefined) return result
    }
    return false
  }
  function paint(item: typeof items[number]) {
    if (seen.has(item)) return
    seen.add(item)
    if (item.part.kind !== 'reference') {
      for (const other of items) {
        if (other.right <= item.left || other.left >= item.right ||
            other.top >= item.bottom || other.bottom <= item.top) continue
        if (!seen.has(other) && behind(other, item)) paint(other)
      }
    }
    ordered.push(item)
  }
  items.filter(b => b.part.kind === 'reference').forEach(paint)
  items.forEach(paint)
  return ordered
}

export type Projected = ReturnType<typeof boxes>[number]

export function extent(objects: Projected[]) {
  return bounds(objects.flatMap(b => [{ x:b.left, y:b.top }, { x:b.right, y:b.bottom }]))
}

// Even-odd coverage handles both convex board faces and the open
// profiles of brackets and clamps, regardless of how they are tilted.
function covers(face: XY[], point: XY) {
  let inside = false
  for (let i=0, j=face.length-1; i<face.length; j=i++) {
    const a = face[i], b = face[j]
    // A shared outline also hides the coincident reference line beneath it.
    if (point.x >= Math.min(a.x,b.x) && point.x <= Math.max(a.x,b.x) &&
        point.y >= Math.min(a.y,b.y) && point.y <= Math.max(a.y,b.y) &&
        Math.abs((point.x-a.x)*(b.y-a.y)-(point.y-a.y)*(b.x-a.x)) < 1e-10) return true
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) inside = !inside
  }
  return inside
}

// Pick a leader endpoint on a visible face rather than labelling the
// center of an object that may be hidden behind a different board.
export function anchors(items: Projected[], limit = Infinity) {
  // Build silhouettes for print only. Fine thread and engraving marks
  // are unnecessary for locating the solid under a leader endpoint.
  const solids = items.map(item => ({
    ...item, surfaces: item.part.kind === 'hardware'
      ? hardwareGeometry(item.part,item.view,0).filter(s=>!s.detail)
      : item.faces,
  }))
  const visible = solids.map((item, index) => {
    const above = solids.slice(index+1).filter(b => b.part.kind !== 'reference' &&
      b.right >= item.left && b.left <= item.right && b.bottom >= item.top && b.top <= item.bottom)
    const targets: XY[] = []
    const occluded = (point: XY) => above.some(b => point.x >= b.left && point.x <= b.right &&
      point.y >= b.top && point.y <= b.bottom && b.surfaces.some(f => covers(f.points,point)))
    for (const {points: [p,q,,s]} of item.faces) {
      const across = Math.abs(q.x-p.x) > Math.abs(s.x-p.x)
      const fractions = Array.from({length: 19}, (_,i) => (i+1)/20)
      const depth = item.part.kind === 'reference' ? [0,1] : [.5,.25,.75,.1,.9]
      for (const f of fractions) for (const d of depth) {
        const [u,v] = across ? [f,d] : [d,f]
        const point = {
          x:p.x + (q.x-p.x)*u + (s.x-p.x)*v,
          y:p.y + (q.y-p.y)*u + (s.y-p.y)*v,
        }
        if (item.part.kind === 'hardware' && !item.surfaces.some(f => covers(f.points,point))) continue
        if (!occluded(point)) targets.push(point)
      }
    }
    // A very thin angled bracket may fall entirely between samples.
    if (!targets.length && item.part.kind === 'hardware') {
      for (const surface of item.surfaces) for (const point of surface.points) {
        if (!occluded(point)) targets.push(point)
      }
    }
    const {left,right} = bounds(targets)
    return { id:item.part.id, center:(left+right)/2, span:right-left, targets }
  }).filter(b => b.targets.length).slice(0,limit).sort((a,b) => a.span - b.span)
  const {left, right, top} = extent(items)
  const slots = visible.map((_,i) => left + (right-left)*(i+.5)/visible.length)
  const free = slots.slice()
  // Narrow pieces have few viable leader endpoints. Allocate their
  // columns first, then untangle crossings by sorting the endpoints.
  function place({id,targets}:typeof visible[number],label:number) {
    const cost = (p: XY) => Math.abs(p.x-label) + (p.y-top)*.05
    const point = targets.reduce((best,p) => cost(p) < cost(best) ? p : best)
    return { id, point, label }
  }
  const assigned = visible.map(item => {
    const label = free.reduce((best,x) =>
      Math.abs(x-item.center) < Math.abs(best-item.center) ? x : best)
    free.splice(free.indexOf(label),1)
    return { item, ...place(item,label) }
  })
  return assigned.sort((a,b) => a.point.x-b.point.x).map(({item},i) => place(item,slots[i]))
}
