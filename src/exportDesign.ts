import { axes } from './design'
import type { Design, Part } from './model'

// Allowlist design fields. Never include a database document, account details,
// editor state or a second, competing position for a constrained axis.
function portablePart(part: Part) {
  const { id, kind, name, material, length, width, thickness, orientation, rotation, hardware, gauge } = part
  const positions: Partial<Pick<Part,'x'|'y'|'z'>> = {}
  const anchors: Part['anchors'] = {}
  for (const axis of axes) {
    const link = part.anchors?.[axis]
    if (link) {
      const {target, from, to, offset} = link
      anchors[axis] = {target, from, to, offset}
    } else positions[axis] = part[axis]
  }
  return {
    id, kind, name, material, length, width, thickness, orientation, rotation,
    hardware, gauge, ...positions, anchors: part.anchors ? anchors : undefined,
  }
}

export function exportDesignJson(design: Design) {
  return JSON.stringify({
    version: 1,
    title: design.title,
    unit: design.unit,
    measurements: 'exact-inches',
    parts: design.parts.map(portablePart),
    stock: design.stock && {
      kerf: design.stock.kerf, trim: design.stock.trim,
      boards: design.stock.boards.map(({id,source,material,grain,length,width,thickness,order}) =>
        ({id,source,material,grain,length,width,thickness,order})),
    },
  }, null, 2) + '\n'
}

export function downloadDesign(design: Design) {
  download(exportDesignJson(design), 'application/json', design.title, '.json')
}

export function download(text: string, type: string, title: string, extension: string) {
  const file = new Blob([text], {type})
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  const stem = title.replace(/[^\p{L}\p{N} _-]+/gu,' ').replace(/\s+/g,' ').trim()
  link.download = (Array.from(stem).slice(0,56).join('') || 'Crosscut') + extension
  try {
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30_000)
  }
}
