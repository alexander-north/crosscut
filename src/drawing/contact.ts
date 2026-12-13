import { size, type Part, type Point, type Unit } from '../model'
import { axes } from './geometry'

const tolerance = 1e-9
type Solid = { part:Part; max:Point }

export function contactTargets(part:Part, visible:Part[], hidden:Part[] = [], selection:string[] = []): Solid[] {
  // Descendants follow the moving part, so none of them can provide
  // an independent bearing surface. Build this set once per drag.
  const children = new Map<string,Set<string>>()
  for (const p of [...visible,...hidden]) for (const anchor of Object.values(p.anchors ?? {})) {
    if (!anchor) continue
    if (!children.has(anchor.target)) children.set(anchor.target,new Set())
    children.get(anchor.target)!.add(p.id)
  }
  const linked = new Set([part.id,...selection])
  for (const id of linked) for (const child of children.get(id) ?? []) linked.add(child)
  return visible.filter(p=>!linked.has(p.id)).map(p=>{
    const s = size(p)
    return { part:p, max:{ x:p.x+s.x, y:p.y+s.y, z:p.z+s.z } }
  })
}

// Find the closest face-to-face placement of the measured bounding boxes.
// An exact mating surface can be off-grid. Keep sliding axes on-grid,
// require positive overlap on both and never move a fixed coordinate.
export function contact(part:Part, desired:Point, targets:Solid[], unit:Unit): Point | null {
  const ticks = unit === 'in' ? 16 : 25.4
  const s = size(part)
  let result: Point | null = null
  let best = Infinity
  for (const target of targets) for (const normal of axes) {
    for (const face of [target.part[normal]-s[normal],target.max[normal]]) {
      const position = {...desired}
      if (desired[normal] === part[normal]) {
        if (Math.abs(face-part[normal]) > tolerance) continue
      } else position[normal] = face
      let distance = (face-desired[normal])**2
      for (const a of axes) {
        if (a === normal) continue
        const min = target.part[a]-s[a]+tolerance, max = target.max[a]-tolerance
        if (desired[a] !== part[a]) {
          const lo = Math.ceil(min*ticks)/ticks, hi = Math.floor(max*ticks)/ticks
          if (lo > hi) { distance = Infinity; break }
          position[a] = Math.min(hi,Math.max(lo,desired[a]))
        }
        if (position[a] < min || position[a] > max) { distance = Infinity; break }
        distance += (position[a]-desired[a])**2
      }
      if (distance >= best) continue
      // Avoid sliding through another board while seeking a surface.
      if (part.kind === 'board' && targets.some(t=>t.part.kind === 'board' &&
        axes.every(a => position[a] < t.max[a]-tolerance &&
          position[a]+s[a] > t.part[a]+tolerance))) continue
      best = distance
      result = position
    }
  }
  return result
}
