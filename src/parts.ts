import { size, type Unit, type Design, type Part, type Axis } from './model'
import { splitRow } from './csv'
import { parseEdit, format, readField, snap, ticks } from './units'
import { axes, move, resolve } from './design'

export const orientations = {
  xzy: 'Flat · left to right',
  xyz: 'Upright · left to right',
  yxz: 'Vertical · facing front',
  yzx: 'Vertical · facing side',
  zxy: 'Flat · front to back',
  zyx: 'Upright · front to back',
}
export const kinds = { board: 'Board', hardware: 'Hardware', reference: 'Reference' }
export const edges = {
  x: ['Left', 'Centre', 'Right'],
  y: ['Bottom', 'Centre', 'Top'],
  z: ['Rear', 'Centre', 'Front'],
}
export function nextId(parts: Part[], kind: Part['kind']) {
  const prefix = { board: 'A', hardware: 'B', reference: 'R' }[kind]
  // Imported IDs can be words, or contain numeric-looking text such as A1e9.
  const ids = new Set(parts.map((p) => p.id.toUpperCase()))
  let highest = 0
  for (const id of ids) {
    if (id.startsWith(prefix) && /^[0-9]{1,6}$/.test(id.slice(1)))
      highest = Math.max(highest, Number(id.slice(1)))
  }
  let n = highest + 1
  while (ids.has(prefix + String(n).padStart(2, '0'))) n++
  return prefix + String(n).padStart(2, '0')
}

export function pastePart(design: Design, source: Part, ordinal: number) {
  const step = ordinal / ticks(design.unit)
  const copy: Part = {
    ...source,
    // Copies have their own coordinates, even when the source followed a parent.
    anchors: undefined,
    name: source.name.slice(0, 155) + ' copy',
    id: nextId([...design.parts, source], source.kind),
    x: source.x + step,
  }
  return resolve({ ...design, parts: [...design.parts, copy] })
}
export function newBoard(parts: Part[], source?: Part, unit: Unit = 'in'): Part {
  const id = nextId(parts, source?.kind ?? 'board')
  const y = parts.length ? snap(Math.max(...parts.map((p) => p.y + size(p).y)) + 1, unit) : 0
  if (source) return { ...source, id, name: source.name.slice(0, 155) + ' copy', anchors: undefined, y }
  return {
    id,
    name: 'Board ' + id,
    material: 'Pine',
    length: snap(24, unit),
    width: snap(5.5, unit),
    thickness: snap(0.75, unit),
    x: 0,
    y,
    z: 0,
    orientation: 'xzy',
    kind: 'board',
  }
}
export function readRows(text: string, design: Design) {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim())
  if (!text.trim()) throw Error('Enter at least one row.')
  const parts = design.parts.slice()
  rows.forEach((row, i) => {
    const cells = splitRow(row)
    const [name, l, w, t, material, qty] = cells
    if (i === 0 && name.toLowerCase() === 'name' && l?.toLowerCase() === 'length') return
    const count = Number(qty || 1)
    if (
      !name ||
      name.length > 160 ||
      cells.length > 6 ||
      material?.length > 160 ||
      !Number.isInteger(count) ||
      count < 1
    )
      throw Error(
        'Check row ' +
          (i + 1) +
          '. Enter a name, three positive dimensions and an optional material and whole quantity.',
      )
    const [length, width, thickness] = (
      [
        ['Length', l],
        ['Width', w],
        ['Thickness', t],
      ] as const
    ).map(([label, raw]) => {
      try {
        return readField(raw ?? '', design.unit, { key: label, label, positive: true })
      } catch (e) {
        throw Error('Check row ' + (i + 1) + '. ' + (e as Error).message)
      }
    })
    if (parts.length + count > 500) throw Error('A design holds up to 500 parts.')
    for (let j = 0; j < count; j++)
      parts.push({
        ...newBoard(parts, undefined, design.unit),
        name,
        material: material || 'Pine',
        length,
        width,
        thickness,
      })
  })
  if (parts.length === design.parts.length) throw Error('Enter a part below the header.')
  return resolve({ ...design, parts })
}
export function change(design: Design, part: Part) {
  return resolve({ ...design, parts: design.parts.map((p) => (p.id === part.id ? part : p)) })
}
export function without(design: Design, id: string) {
  return {
    ...design,
    parts: design.parts
      .filter((p) => p.id !== id)
      .map((p) => {
        const anchors = { ...p.anchors }
        for (const a of axes) if (anchors[a]?.target === id) delete anchors[a]
        return { ...p, anchors }
      }),
  }
}
export function affected(before: Design, after: Design) {
  const result: string[] = []
  after.parts.forEach((p) => {
    const old = before.parts.find((a) => a.id === p.id)
    if (!old) return
    const details = axes
      .filter((axis) => Math.abs(old[axis] - p[axis]) > 1e-9)
      .map(
        (axis) =>
          axis.toUpperCase() + ' ' + format(old[axis], after.unit) + ' → ' + format(p[axis], after.unit),
      )
    if (details.length) result.push(p.id + ' ' + p.name + ' · ' + details.join(', '))
  })
  return result
}
export function instruction(input: string, design: Design) {
  const m = input
    .trim()
    .replace(/\.$/, '')
    .match(/^move\s+(?:the\s+)?(.+?)\s+(up|down|left|right|forward|back|backward)\s+(.+)$/i)
  if (!m) throw Error('Try “move A02 up two inches”.')
  const [, target, direction, amount] = m.map((v) => v.toLowerCase())
  const keys: Record<string, [Axis, number]> = {
    up: ['y', 1],
    down: ['y', -1],
    left: ['x', -1],
    right: ['x', 1],
    forward: ['z', 1],
    back: ['z', -1],
    backward: ['z', -1],
  }
  const [axis, sign] = keys[direction]
  const words = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
  ]
  const n = parseEdit(
    amount.replace(/^[a-z]+/, (w) => (words.includes(w) ? String(words.indexOf(w)) : w)),
    design.unit,
  )
  if (!(n > 0 && n <= 1e6)) throw Error('Enter a positive distance, such as 1/2 in or 15 mm.')
  const exact = design.parts.filter((p) => p.id.toLowerCase() === target)
  const matches = exact.length ? exact : design.parts.filter((p) => p.name.toLowerCase().includes(target))
  if (!matches.length) throw Error('No matching part. Try its ID.')
  return {
    matches,
    apply: (p: Part) => change(design, move(p, { [axis]: p[axis] + n * sign })),
  }
}
