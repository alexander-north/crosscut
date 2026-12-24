import type { Part, Unit } from '../model'
import { approximate, format } from '../units'
import { gaugeOf, hardwareType } from '../hardware/presets'

export interface Row {
  part: Part
  ids: string[]
  names: string[]
}

// Prefer the original grid (fractional inches or whole millimeters).
// Portable designs can also contain decimal inches on neither grid.
// Those print to 1/100000 inch unless the caller needs the exact value back.
export function printDimension(value: number, unit: Unit, exact = false) {
  const display = format(value, unit)
  if (!approximate(value, unit)) return { size: display }
  const other = unit === 'in' ? 'mm' : 'in'
  const decimal = exact ? value : Number(value.toFixed(5)) || value
  const size = approximate(value, other) ? decimal + '″' : format(value, other)
  return { size, rounded: display }
}

// Position and orientation in the assembly do not affect purchasing.
// A hardware name can identify a different item even at the same size.
export function groupParts(parts: Part[], limit = 180): Row[] {
  const groups = new Map<string, Row>()
  const rows: Row[] = []
  for (const part of parts) {
    if (part.kind === 'reference') continue
    const key = JSON.stringify([
      part.kind, part.kind === 'hardware' ? [part.name, hardwareType(part), gaugeOf(part), part.gauge == null] : null,
      part.material, part.thickness, part.width, part.length,
    ])
    let row = groups.get(key)
    // Bound a single row so even a large run can break across sheets.
    if (!row || row.ids.join(', ').length + part.id.length > limit ||
        (!row.names.includes(part.name) && row.names.join(', ').length + part.name.length > limit)) {
      row = { part, ids: [], names: [] }
      rows.push(row)
      groups.set(key, row)
    }
    row.ids.push(part.id)
    if (!row.names.includes(part.name)) row.names.push(part.name)
  }
  return rows.sort((a, b) => Number(a.part.kind === 'hardware') - Number(b.part.kind === 'hardware'))
}

// Keep section and column headings with their first measured row.
// A page after the elevation has the full drawing area for continuation rows.
export function paginate(rows: Row[], heights: number[], first: number, next: number, heading: number) {
  const pages: Row[][] = [[]]
  let page = pages[0]
  let space = first
  rows.forEach((row, i) => {
    const header = page.at(-1)?.part.kind === row.part.kind ? 0 : heading
    const height = heights[i]
    if (space < height + header) {
      page = []
      pages.push(page)
      space = next - heading
    } else space -= header
    page.push(row)
    space -= height
  })
  return pages
}
