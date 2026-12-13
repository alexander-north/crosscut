import type { Part, HardwareType } from '../model'

const presets = {
  screw:       { name: 'Screw',         length: 2, width: 3/8, thickness: 3/8, gauge: 3/16, orientation: 'yxz' },
  nail:        { name: 'Nail',          length: 2, width: 1/4, thickness: 1/4, gauge: 1/8,  orientation: 'yxz' },
  'c-clamp':   { name: 'C-clamp',       length: 3/4, width: 4, thickness: 3, gauge: 3/8,   orientation: 'xyz' },
  'l-bracket': { name: 'L-bracket',     length: 3, width: 2, thickness: 1, gauge: 1/8,     orientation: 'yzx' },
  'c-bracket': { name: 'C-bracket',     length: 3, width: 2, thickness: 1, gauge: 1/8,     orientation: 'yzx' },
  strap:       { name: 'Straight strap',length: 6, width: 1, thickness: 1/8, gauge: undefined, orientation: 'xyz' },
} as const

export function hardwareType(p: Part): HardwareType {
  return p.hardware ?? 'c-clamp'
}

export function hardwareName(p: Part) {
  return presets[hardwareType(p)].name
}

export function hardwarePreset(p: Part, hardware: HardwareType): Part {
  const preset = presets[hardware]
  return { ...p, ...preset, kind: 'hardware', hardware,
    name: p.kind === 'hardware' && p.name !== hardwareName(p) ? p.name : preset.name,
    material: p.kind === 'hardware' && p.material ? p.material : 'Steel' }
}

// Documents created before the preset library store the clamp envelope only.
// Infer a frame that fits the saved dimensions without changing the envelope.
export function gaugeOf(p: Part) {
  if (p.gauge != null) return p.gauge
  const {length, width, thickness} = p
  switch (hardwareType(p)) {
    case 'c-clamp': return Math.min(width/10, thickness/8, length/2)
    case 'l-bracket':
    case 'c-bracket': return Math.min(1/8, length/8, width/8)
    case 'screw':
    case 'nail': return width/2
    case 'strap': return thickness
  }
}

type Field = { key: 'length'|'width'|'thickness'|'gauge'; label: string; value: number }
const dimensions = ['length', 'width', 'thickness', 'gauge'] as const
const labels = {
  screw:       ['Overall', 'Head Ø', '', 'Shaft Ø'],
  nail:        ['Overall', 'Head Ø', '', 'Shaft Ø'],
  'c-clamp':   ['Body width', 'Height', 'Reach', 'Frame'],
  'l-bracket': ['Height', 'Reach', 'Body width', 'Wall'],
  'c-bracket': ['Height', 'Reach', 'Body width', 'Wall'],
  strap:       ['Length', 'Width', 'Thickness', ''],
}

export function hardwareFields(p: Part): Field[] {
  const names = labels[hardwareType(p)]
  return dimensions.map((key, i) => ({ key, label: names[i], value: p[key] ?? gaugeOf(p) }))
    .filter(f => f.label)
}

function problem(p: Part) {
  if (p.kind !== 'hardware') return
  const g = gaugeOf(p)
  if (![p.length, p.width, p.thickness, g].every(n => n > 0 && n <= 1e6))
    return 'Use positive measurements up to 1,000,000 inches.'
  switch (hardwareType(p)) {
    case 'screw':
    case 'nail':
      if (g > p.width) return 'The shaft cannot be wider than the head.'
      if (p.width !== p.thickness) return 'The head must have a circular section.'
      break
    case 'c-clamp':
      if (g >= p.width/2 || g >= p.thickness) return 'Frame must be less than half the height and less than the reach.'
      break
    case 'l-bracket':
      if (g >= Math.min(p.length, p.width)) return 'Wall must be smaller than both legs.'
      break
    case 'c-bracket':
      if (g >= p.length/2 || g >= p.width) return 'Wall must be less than half the height and less than the reach.'
  }
}

export function validateHardware(p: Part) {
  return !problem(p)
}

export function normalizeHardware(p: Part): Part {
  const result = { ...p }
  if (p.kind !== 'hardware') {
    delete result.gauge
    delete result.hardware
    return result
  }
  const type = hardwareType(p)
  if (type === 'nail' || type === 'screw') result.thickness = p.width
  if (type === 'strap') delete result.gauge
  const error = problem(result)
  if (error) throw new Error(error)
  return result
}
