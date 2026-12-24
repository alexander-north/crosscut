import type { Design } from './model'
import { hardwareName } from './hardware/presets'
import { groupParts, printDimension } from './paper/rows'

// Spreadsheets run a cell that starts with one of these as a formula, even
// when it is quoted. A leading apostrophe makes it text.
export function cell(value: string | number) {
  let text = String(value)
  if (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text)) text = "'" + text
  return /[",\r\n\t]|^\s|\s$/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

// Only a field that opens with a quote is quoted, so 4' 6" stays as typed.
export function splitRow(row: string) {
  if (row.includes('\t')) return row.split('\t').map((s) => s.trim())
  const cells: string[] = []
  for (const [, quoted, plain] of (row + ',').matchAll(/\s*(?:"((?:[^"]|"")*)"\s*|([^,]*)),/g))
    cells.push(quoted === undefined ? plain.trim() : quoted.replaceAll('""', '"').trim())
  return cells
}

export function cutListCsv({ parts, unit }: Design) {
  const size = (n: number) => printDimension(n, unit).size.replace('″', ' in')
  const rows = groupParts(parts, Infinity).map(({ part, ids, names }) => [
    names.join(', '),
    size(part.length),
    size(part.width),
    size(part.thickness),
    part.material,
    ids.length,
    part.kind === 'hardware' ? hardwareName(part) : 'Board',
    ids.join(' '),
  ])
  const heading = ['Name', 'Length', 'Width', 'Thickness', 'Material', 'Quantity', 'Type', 'Part IDs']
  // The byte order mark makes Excel read UTF-8.
  return '\ufeff' + [heading, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
