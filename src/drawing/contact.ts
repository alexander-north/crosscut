import { isAngled, size, type Part, type Point, type Unit, type View } from '../model'
import { axes } from './geometry'
import { normal as planeNormal } from './camera'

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
// require positive overlap on both and normally keep fixed coordinates.
export function contact(part:Part, desired:Point, targets:Solid[], unit:Unit, radius=0, view?:View): Point | null {
  const ticks = unit === 'in' ? 16 : 25.4
  const s = size(part)
  const hidden = view && view !== 'Three-quarter' ? planeNormal[view] : undefined
  const collides = (position:Point) => part.kind === 'board' && targets.some(t=>t.part.kind === 'board' &&
    axes.every(a => position[a] < t.max[a]-tolerance &&
      position[a]+s[a] > t.part[a]+tolerance))
  let result: Point | null = null
  let side: Solid | undefined
  let best = Infinity
  let bestRank = Infinity
  for (const target of targets) for (const normal of axes) {
    for (const face of [target.part[normal]-s[normal],target.max[normal]]) {
      const position = {...desired}
      if (desired[normal] === part[normal]) {
        if (Math.abs(face-part[normal]) > tolerance) continue
      } else position[normal] = face
      let distance = (face-desired[normal])**2
      let supported = true
      for (const a of axes) {
        if (a === normal) continue
        const min = target.part[a]-s[a]+tolerance, max = target.max[a]-tolerance
        if (desired[a] !== part[a]) {
          const lo = Math.ceil(min*ticks)/ticks, hi = Math.floor(max*ticks)/ticks
          if (lo > hi) { distance = Infinity; break }
          position[a] = Math.min(hi,Math.max(lo,desired[a]))
        }
        if (position[a] < min || position[a] > max) { distance = Infinity; break }
        const span = Math.min(s[a],target.max[a]-target.part[a])
        const overlap = Math.min(position[a]+s[a],target.max[a])-Math.max(position[a],target.part[a])
        if (overlap < span/2-tolerance) supported = false
        distance += (position[a]-desired[a])**2
      }
      // Near an end, a tiny overshoot can make the long side closer.
      // Prefer at least half coverage in both directions within pointer
      // tolerance. On a very thin board one pixel of drift can itself
      // be an exact side contact. Defer that sliver to a supported end.
      const thinSide = !supported && desired[normal] !== part[normal] &&
        Math.min(s[normal],target.max[normal]-target.part[normal]) <= radius/3
      const rank = distance <= tolerance**2 && !thinSide ? 0 : supported && distance <= radius**2 ? 1 : 2
      if (!Number.isFinite(distance) || rank > bestRank || (rank === bestRank && distance >= best)) continue
      // Avoid sliding through another board while seeking a surface.
      if (collides(position)) continue
      best = distance
      bestRank = rank
      result = position
      side = normal === hidden ? target : undefined
      // Straighten a small sideways drift between matching ends. Leave
      // fixed axes and deliberately sliding contacts alone.
      if (supported && distance <= radius**2 && desired[normal] !== part[normal]) {
        for (const a of axes) {
          if (a === normal || desired[a] === part[a]) continue
          const edge = target.part[a]
          if (edge === position[a] || Math.abs(edge+s[a]-target.max[a]) > tolerance ||
              Math.abs(edge*ticks-Math.round(edge*ticks)) > tolerance ||
              distance+(edge-desired[a])**2 > radius**2) continue
          const aligned = {...position,[a]:edge}
          if (!collides(aligned)) result = aligned
        }
      }
    }
  }
  // A board sliding on the near or far face can catch on a one-tick
  // sliver. At the outline, move it inward to bear on the nearest edge.
  if (!hidden || !result || !side || part[hidden] !== desired[hidden] ||
      part.kind !== 'board' || side.part.kind !== 'board' || isAngled(part) || isAngled(side.part)) return result
  const inset = Math.min(s[hidden],side.max[hidden]-side.part[hidden])
  const depth = part[hidden] + (Math.abs(part[hidden]-side.max[hidden]) <= tolerance ? -inset : inset)
  const reach = Math.max(radius, 1/ticks) + tolerance
  const visible = axes.filter(a=>a !== hidden)
  let nearest = Infinity
  let seated = result
  for (const [i,a] of visible.entries()) {
    const tangent = visible[1-i]
    if (desired[tangent] >= side.max[tangent]-tolerance ||
        desired[tangent]+s[tangent] <= side.part[tangent]+tolerance) continue
    for (const face of [side.part[a]-s[a],side.max[a]]) {
      const distance = Math.abs(desired[a]-face)
      if (Math.abs(result[a]-face) > reach || distance >= nearest) continue
      const candidate = {...desired,[hidden]:depth,[a]:face}
      if (collides(candidate)) continue
      nearest = distance
      seated = candidate
    }
  }
  return seated
}
