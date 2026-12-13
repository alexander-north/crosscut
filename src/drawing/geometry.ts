import { Vector3 } from 'three'
import { size, type Axis, type Part, type Point, type View } from '../model'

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
  function paint(item: typeof items[number]) {
    if (seen.has(item)) return
    seen.add(item)
    if (item.part.kind !== 'reference') {
      for (const other of items) {
        if (other.right <= item.left || other.left >= item.right ||
            other.top >= item.bottom || other.bottom <= item.top) continue
        const behind = axes.some(a => eye[a] > 0 ? other.max[a] <= item.part[a] + 1e-9
          : eye[a] < 0 && other.part[a] >= item.max[a] - 1e-9)
        if (behind) paint(other)
      }
    }
    ordered.push(item)
  }
  items.filter(b => b.part.kind === 'reference').forEach(paint)
  items.forEach(paint)
  return ordered
}
