import { Vector3 } from 'three'
import { size, type Axis, type Part, type Point, type Unit, type View } from '../model'

export const axes: Axis[] = ['x', 'y', 'z']

// Direction from object to viewer, with front at +Z. Up is +Y except
// when looking straight down or up, when X must still point right.
const eyes: Record<View, [number, number, number]> = {
  'Three-quarter': [0.74, 0.59, 1],
  Top: [0, 1, 0], Underside: [0, -1, 0], Side: [1, 0, 0],
  Front: [0, 0, 1], Back: [0, 0, -1],
}

export function camera(view: View) {
  const eye = new Vector3(...eyes[view]).normalize()
  const right = Math.abs(eye.y) === 1 ? new Vector3(1, 0, 0)
    : new Vector3().crossVectors(new Vector3(0, 1, 0), eye).normalize()
  const down = new Vector3().crossVectors(right, eye)
  const project = (p: Point) => ({ x: right.dot(p), y: down.dot(p) })
  return { eye, right, down, project }
}

export type XY = { x: number; y: number }

// Snap absolute coordinates only where the pointer has moved. Preserve
// off-grid values on the hidden axis and during a single-axis drag.
export function dragged(origin: Point, view: View, unit: Unit, dx: number, dy: number): Point {
  const {right, down} = camera(view)
  const ticks = unit === 'in' ? 16 : 25.4
  const position = { x:origin.x, y:origin.y, z:origin.z }
  if (view !== 'Three-quarter') for (const a of axes) {
    const delta = right[a]*dx + down[a]*dy
    if (delta !== 0) {
      const value = origin[a]+delta
      position[a] = Math.sign(value)*Math.round(Math.abs(value)*ticks)/ticks || 0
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
    const s = size(part)
    const max = { x: part.x + s.x, y: part.y + s.y, z: part.z + s.z }
    const faces = axes.filter(a => eye[a] !== 0).map(axis => {
      const [u,v] = axes.filter(a => a !== axis)
      const points = [[0,0],[1,0],[1,1],[0,1]].map(([i,j]) => project({
        x: part.x, y: part.y, z: part.z,
        [axis]: eye[axis] > 0 ? max[axis] : part[axis],
        [u]: i ? max[u] : part[u], [v]: j ? max[v] : part[v],
      }))
      return { axis, points }
    })
    return { part, max, faces, ...bounds(faces.flatMap(f => f.points)) }
  })

  // For disjoint solids sharing a sight line, a separating plane orders
  // the two boxes. Center depth alone fails for unequal board lengths.
  const ordered: typeof items = []
  const seen = new Set<typeof items[number]>()
  const behind = (b: typeof items[number], front: typeof items[number]) => axes.some(a =>
    eye[a] > 0 ? b.max[a] <= front.part[a] + 1e-9 :
    eye[a] < 0 && b.part[a] >= front.max[a] - 1e-9)
  function paint(item: typeof items[number]) {
    if (seen.has(item)) return
    seen.add(item)
    if (item.part.kind !== 'reference') {
      for (const other of items) {
        if (other.right <= item.left || other.left >= item.right ||
            other.top >= item.bottom || other.bottom <= item.top) continue
        if (behind(other, item) && !behind(item, other)) paint(other)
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

// A point lies in a projected face iff the signed distances to each
// consecutive oriented edge all have the same sign.
function covers(face: XY[], point: XY) {
  const cross = face.map((p,i) => {
    const q = face[(i+1)%4]
    return (point.x-p.x)*(q.y-p.y) - (point.y-p.y)*(q.x-p.x)
  })
  return cross.every(n => n >= 0) || cross.every(n => n <= 0)
}

// Pick a leader endpoint on a visible face rather than labelling the
// center of an object that may be hidden behind a different board.
export function anchors(items: Projected[], limit = Infinity) {
  const visible = items.map((item, index) => {
    const above = items.slice(index+1).filter(b => b.part.kind !== 'reference')
    const targets: XY[] = []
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
        if (!above.some(b => point.x >= b.left && point.x <= b.right &&
          point.y >= b.top && point.y <= b.bottom && b.faces.some(f => covers(f.points,point)))) {
          targets.push(point)
        }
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
