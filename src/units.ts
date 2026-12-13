import type { Unit } from './model'
export function ticks(unit: Unit) {
  return unit === 'in' ? 16 : 25.4
}
export function snap(value: number, unit: Unit) {
  const scale = ticks(unit)
  return (Math.sign(value) * Math.round(Math.abs(value) * scale + 1e-10)) / scale
}
export function approximate(value: number, unit: Unit) {
  return Math.abs(snap(value, unit) - value) > 1e-8
}
export function measure(value: number, unit: Unit) {
  const rounded = snap(value, unit)
  if (unit === 'mm') return String(Math.round(rounded * 25.4))
  const n = Math.abs(rounded)
  if (Number.isInteger(n)) return String(rounded)
  const whole = Math.floor(n)
  let numerator = Math.round((n - whole) * 16),
    denominator = 16
  while (numerator > 0 && numerator % 2 === 0) {
    numerator /= 2
    denominator /= 2
  }
  return (rounded < 0 ? '-' : '') + (whole ? whole + ' ' : '') + numerator + '/' + denominator
}
export function format(value: number, unit: Unit): string {
  const label = measure(value, unit)
  // A small legacy part can be below one display increment. Never label it as zero.
  if (label === '0' && approximate(value, unit))
    return (value < 0 ? '−' : '') + (unit === 'in' ? '<1/16″' : '<1 mm')
  return (approximate(value, unit) ? '≈' : '') + label + (unit === 'mm' ? ' mm' : '″')
}
export function parseEdit(input: string, unit: Unit) {
  const value = parseLength(input, unit)
  const suffix = input
    .trim()
    .toLowerCase()
    .match(/(mm|cm|inches|inch|in|″|")$/)?.[0]
  const grid = suffix ? (suffix === 'mm' || suffix === 'cm' ? 'mm' : 'in') : unit
  return snap(value, grid)
}
export function parseLength(input: string, unit: Unit): number {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/[−–]/g, '-')
    .replace(
      /[½¼¾⅛⅜⅝⅞]/g,
      (c) => ' ' + ['1/2', '1/4', '3/4', '1/8', '3/8', '5/8', '7/8']['½¼¾⅛⅜⅝⅞'.indexOf(c)],
    )
    .trim()
  const suffix = s.match(/(mm|cm|inches|inch|in|″|")$/)?.[0]
  if (suffix) s = s.slice(0, -suffix.length).trim()
  const m = s.match(/^([+-]?)(?:(\d+)[ -]+)?(\d+)\s*\/\s*(\d+)$/)
  const n = m
    ? (m[1] === '-' ? -1 : 1) * (Number(m[2] || 0) + Number(m[3]) / Number(m[4]))
    : /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)
      ? Number(s)
      : NaN
  return (suffix || unit) === 'mm' ? n / 25.4 : suffix === 'cm' ? n / 2.54 : n
}
