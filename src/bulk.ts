import { resolve } from './design'
import { size, type Design } from './model'
import { without } from './parts'
import { pasteGroup, translate } from './selection'
import { snap } from './units'

export function removeParts(design: Design, ids: string[]) {
  return ids.reduce(without, design)
}
// Copies go above the design, like a single duplicate, and keep their own links.
export function duplicateParts(design: Design, ids: string[]) {
  const source = design.parts.filter((p) => ids.includes(p.id))
  const next = pasteGroup(design, source, 0)
  const added = next.parts.slice(design.parts.length).map((p) => p.id)
  const top = snap(Math.max(...design.parts.map((p) => p.y + size(p).y)) + 1, design.unit)
  const y = top - Math.min(...source.map((p) => p.y))
  return { design: translate(next, added, { y }), added }
}
// Hardware keeps its own proportions, so only boards and references change size.
export function setParts(design: Design, ids: string[], patch: { material?: string; thickness?: number }) {
  return resolve({
    ...design,
    parts: design.parts.map((p) => {
      if (!ids.includes(p.id)) return p
      const next = { ...p }
      if (patch.material !== undefined) next.material = patch.material
      if (patch.thickness !== undefined && p.kind !== 'hardware') next.thickness = patch.thickness
      return next
    }),
  })
}
