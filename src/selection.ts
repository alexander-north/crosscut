import { axes, resolve } from './design'
import { size, type Design, type Point, type Axis, type Part } from './model'
import { ticks } from './units'
import { nextId, pastePart } from './parts'

// An unselected part inherits its target's movement on each attached axis.
// Selected descendants must not move twice when their parent also moves.
function offsetParts(design: Design, shifts: Map<string, Partial<Point>>) {
  const byId = new Map(design.parts.map((p) => [p.id, p]))
  function inherited(id: string, axis: Axis): number {
    const delta = shifts.get(id)?.[axis]
    if (delta !== undefined) return delta
    const parent = byId.get(id)?.anchors?.[axis]?.target
    return parent ? inherited(parent, axis) : 0
  }
  return resolve({
    ...design,
    parts: design.parts.map((p) => {
      const shift = shifts.get(p.id)
      if (!shift) return p
      const next = { ...p }
      for (const a of axes) {
        const delta = shift[a]
        if (delta === undefined) continue
        const link = p.anchors?.[a]
        if (link) {
          const offset = link.offset + (delta - inherited(link.target, a))
          next.anchors = { ...next.anchors, [a]: { ...link, offset } }
        } else next[a] += delta
      }
      return next
    }),
  })
}
export function translate(design: Design, ids: string[], delta: Partial<Point>) {
  return offsetParts(design, new Map(ids.map((id) => [id, delta])))
}
export function alignParts(design: Design, ids: string[], axis: Axis, edge: 0 | 0.5 | 1) {
  const parts = design.parts.filter((p) => ids.includes(p.id))
  if (parts.length < 2) return design
  const min = Math.min(...parts.map((p) => p[axis]))
  const max = Math.max(...parts.map((p) => p[axis] + size(p)[axis]))
  const target = min + (max - min) * edge
  return offsetParts(
    design,
    new Map(parts.map((p) => [p.id, { [axis]: target - (p[axis] + size(p)[axis] * edge) }])),
  )
}
export function pasteGroup(design: Design, source: Part[], ordinal: number) {
  if (source.length === 1) return pastePart(design, source[0], ordinal)
  const copies: Part[] = []
  const ids = new Map<string, string>()
  for (const part of source) {
    const id = nextId([...design.parts, ...source, ...copies], part.kind)
    ids.set(part.id, id)
    copies.push({
      ...part,
      id,
      name: part.name.slice(0, 155) + ' copy',
      anchors: undefined,
      x: part.x + ordinal / ticks(design.unit),
    })
  }
  source.forEach((p, i) => {
    for (const axis of axes) {
      const link = p.anchors?.[axis]
      if (link && ids.has(link.target))
        copies[i].anchors = { ...copies[i].anchors, [axis]: { ...link, target: ids.get(link.target)! } }
    }
  })
  return resolve({ ...design, parts: [...design.parts, ...copies] })
}
