import { size, type Design, type Part, type Axis, type Anchor, type RotationStep } from './model'
export const axes: Axis[] = ['x', 'y', 'z']
export function resolve(design: Design): Design {
  const parts = design.parts.map((p) => ({ ...p }))
  const map = new Map(parts.map((p) => [p.id, p]))
  if (map.size !== parts.length || parts.length > 500) throw Error('Use unique IDs and up to 500 parts.')
  const done = new Set<string>(),
    visiting = new Set<string>()
  function place(p: Part) {
    if (done.has(p.id)) return
    if (visiting.has(p.id)) throw Error('This would create a circular attachment.')
    visiting.add(p.id)
    if (![p.length, p.width, p.thickness].every((n) => n >= 0.000001 && n <= 1e6))
      throw Error('Check the part dimensions. Use positive measurements within 1,000,000 inches.')
    const span = size(p)
    for (const axis of axes) {
      const anchor = p.anchors?.[axis]
      if (anchor) {
        const t = map.get(anchor.target)
        if (!t) throw Error('Attachment target is missing.')
        place(t)
        p[axis] = t[axis] + size(t)[axis] * anchor.to - span[axis] * anchor.from + anchor.offset
      }
      if (!(
        span[axis] >= 0.000001 &&
        span[axis] <= 1e6 &&
        Math.abs(p[axis]) <= 1e6 &&
        Math.abs(anchor?.offset ?? 0) <= 1e6
      ))
        throw Error(
          'Check the measurement. Board sizes must be at least 0.000001 inch and all values within 1,000,000 inches.',
        )
    }
    visiting.delete(p.id)
    done.add(p.id)
  }
  parts.forEach(place)
  return { ...design, parts }
}
export function move(p: Part, position: Partial<Record<Axis, number>>) {
  const anchors = { ...p.anchors }
  for (const axis of axes) {
    const a = anchors[axis]
    if (a && position[axis] != null) anchors[axis] = { ...a, offset: a.offset + (position[axis]! - p[axis]) }
  }
  return { ...p, ...position, anchors }
}
export function rotatePart(part: Part, turn: RotationStep | 'reset'): Part {
  const rotation = turn === 'reset' ? [] : [...(part.rotation ?? [])]
  if (turn !== 'reset') {
    const axis = turn.slice(-1) as Axis
    let count = turn === axis ? 1 : -1
    while (rotation.at(-1)?.endsWith(axis)) count += rotation.pop() === axis ? 1 : -1
    count %= 8
    if (count > 4) count -= 8
    if (count < -4) count += 8
    for (let i = 0; i < Math.abs(count); i++) rotation.push(count < 0 ? (('-' + axis) as RotationStep) : axis)
    if (rotation.length > 256) throw Error('Rotation limit reached. Undo a turn or reset rotation.')
  }
  const anchors = { ...part.anchors }
  const next: Part = { ...part, rotation, anchors }
  if (!rotation.length) delete next.rotation
  const before = size(part),
    after = size(next)
  // Each anchor locates a fraction of the world span. Keep its centre fixed
  // even when the anchor refers to the far edge or a previous turn.
  for (const axis of axes) {
    const delta = before[axis] - after[axis]
    next[axis] += delta / 2
    const a = anchors[axis]
    if (a) anchors[axis] = { ...a, offset: a.offset + delta * (0.5 - a.from) }
  }
  return next
}

export function example(): Design {
  const panel: Part = {
    id: 'A01',
    name: 'Backboard',
    material: 'Pine',
    kind: 'board',
    x: 0,
    y: 0,
    z: 0,
    length: 63,
    width: 10,
    thickness: 1,
    orientation: 'xyz',
  }
  const center: Anchor = { target: panel.id, from: 0.5, to: 0.5, offset: 0 }
  const shelf: Part = {
    ...panel,
    id: 'A02',
    name: 'Rear shelf',
    width: 4,
    orientation: 'xzy',
    anchors: {
      x: center,
      y: { target: panel.id, from: 1, to: 1, offset: -6.6875 },
      z: { target: panel.id, from: 1, to: 0, offset: 0 },
    },
  }
  const inside: Part = {
    ...shelf,
    id: 'A03',
    name: 'Inside shelf',
    length: 62,
    width: 7,
    anchors: { ...shelf.anchors, z: { target: panel.id, from: 0, to: 1, offset: 0 } },
  }
  // Leave a 3/8 inch channel for the clamp spine between the panel and the existing desktop.
  const desk: Part = {
    ...panel,
    id: 'R01',
    kind: 'reference',
    name: 'Desktop',
    material: 'Existing',
    orientation: 'xzy',
    x: -0.5,
    y: 7.5,
    z: 1.375,
    length: 64,
    width: 24,
    thickness: 2.5,
  }
  const clamps = [4, 31, 58].map((x, i): Part => ({
    ...panel,
    id: 'B0' + (i + 1),
    name: 'C-clamp',
    kind: 'hardware',
    hardware: 'c-clamp',
    material: 'Steel',
    length: 0.75,
    width: 4,
    thickness: 3,
    gauge: 0.375,
    y: 6.375,
    x,
    z: 1,
  }))
  return resolve({ title: 'Desk backboard', unit: 'in', parts: [panel, shelf, inside, ...clamps, desk] })
}
