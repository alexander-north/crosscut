import type { Unit } from './model'
// Dragging and nudging move on this grid.
export function ticks(unit: Unit) {
  return unit === 'in' ? 16 : 25.4
}
export function snap(value: number, unit: Unit) {
  const scale = ticks(unit)
  return (Math.sign(value) * Math.round(Math.abs(value) * scale + 1e-10)) / scale
}
export const precision = { in: '1/64″', mm: '0.1 mm' }
// Typed, pasted and imported measurements keep 1/64 inch or 0.1 mm.
export function precise(value: number, unit: Unit) {
  const n = Math.abs(value)
  const rounded =
    unit === 'in' ? Math.round(n * 64 + 1e-10) / 64 : Math.round(n * 254 + 1e-10) / 10 / 25.4
  return Math.sign(value) * rounded
}
export function approximate(value: number, unit: Unit) {
  return Math.abs(precise(value, unit) - value) > 1e-8
}
export function measure(value: number, unit: Unit) {
  const rounded = precise(value, unit)
  if (unit === 'mm') return String(Math.round(rounded * 254) / 10)
  const n = Math.abs(rounded)
  if (Number.isInteger(n)) return String(rounded)
  const whole = Math.floor(n)
  let numerator = Math.round((n - whole) * 64),
    denominator = 64
  while (numerator % 2 === 0) {
    numerator /= 2
    denominator /= 2
  }
  return (rounded < 0 ? '-' : '') + (whole ? whole + ' ' : '') + numerator + '/' + denominator
}
export function format(value: number, unit: Unit): string {
  const label = measure(value, unit)
  // A small legacy part can be below one display increment. Never label it as zero.
  if (label === '0' && approximate(value, unit)) return (value < 0 ? '−' : '') + '<' + precision[unit]
  return (approximate(value, unit) ? '≈' : '') + label + (unit === 'mm' ? ' mm' : '″')
}
function parse(input: string, unit: Unit): { value: number; unit: Unit } {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/[−–]/g, '-')
    .replace(/''/g, '"')
    .replace(/[′’]/g, "'")
    .replace(/”/g, '"')
    .replace(
      /[½¼¾⅛⅜⅝⅞]/g,
      (c) => ' ' + ['1/2', '1/4', '3/4', '1/8', '3/8', '5/8', '7/8']['½¼¾⅛⅜⅝⅞'.indexOf(c)],
    )
    .trim()
  const feet = s.match(/^([+-]?)([^'a-z]+?)\s*(?:'|ft|feet|foot)\s*-?\s*(.*)$/)
  if (feet) {
    const [, sign, whole, rest] = feet
    const first = number(whole)
    const inches = rest ? parse(rest, 'in') : { value: 0, unit: 'in' }
    // 4' 14" or 1/2' 3" is more likely a slip than a measurement.
    const valid =
      first >= 0 &&
      inches.unit === 'in' &&
      inches.value >= 0 &&
      (!rest || (Number.isInteger(first) && inches.value < 12 && !/['f]/.test(rest)))
    return { value: valid ? (sign === '-' ? -1 : 1) * (first * 12 + inches.value) : NaN, unit: 'in' }
  }
  const suffix = s.match(/(mm|cm|m|inches|inch|in|″|")$/)?.[0]
  if (suffix) s = s.slice(0, -suffix.length).trim()
  const per = { mm: 25.4, cm: 2.54, m: 0.0254 }[suffix ?? unit]
  return { value: number(s) / (per ?? 1), unit: suffix ? (per ? 'mm' : 'in') : unit }
}
function number(s: string) {
  const m = s.match(/^([+-]?)(?:(\d+)[ -]+)?(\d+)\s*\/\s*(\d+)$/)
  if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2] || 0) + Number(m[3]) / Number(m[4]))
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN
}
export function parseLength(input: string, unit: Unit) {
  return parse(input, unit).value
}
export function parseEdit(input: string, unit: Unit) {
  const result = parse(input, unit)
  return precise(result.value, result.unit)
}
// Says so when an entry is finer than the model keeps.
export function rounding(input: string, unit: Unit) {
  const { value, unit: grid } = parse(input, unit)
  const kept = precise(value, grid)
  return Math.abs(kept - value) > 1e-8
    ? input.trim() + ' kept as ' + format(kept, grid) + ', to the nearest ' + precision[grid]
    : ''
}
export class MeasurementError extends Error {
  constructor(
    readonly field: string,
    label: string,
    unit: Unit,
    positive: boolean,
  ) {
    super(
      label +
        ' needs ' +
        (positive ? 'a size above zero' : 'a measurement') +
        ', such as ' +
        (unit === 'in' ? '3 1/2, 5\' 6" or 18.5 mm.' : '90, 18.5 or 3 1/2 in.'),
    )
  }
}
export function readField(raw: string, unit: Unit, field: { key: string; label: string; positive?: boolean }) {
  const n = parseEdit(raw, unit)
  if (!Number.isFinite(n) || Math.abs(n) > 1e6 || (field.positive && n <= 0))
    throw new MeasurementError(field.key, field.label, unit, !!field.positive)
  return n
}
