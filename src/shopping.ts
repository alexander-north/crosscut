import type { Design, Part, Unit } from './model'
import { pack, startWork } from './packing'
import type { Blank, Stock } from './stock'

// An assumption the user can change, not a price list or a store's stock.
export const usualLength = (unit: Unit) => (unit === 'in' ? 96 : 2400 / 25.4)

const section = (p: { material: string; width: number; thickness: number }) =>
  JSON.stringify([p.material.trim().toLowerCase(), p.width.toFixed(8), p.thickness.toFixed(8)])
function grouped<T extends { material: string; width: number; thickness: number }>(items: T[]) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = section(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.values()]
}

// The fewest boards of one length found for the unplaced parts, per section.
// Parts that need a longer board are returned instead of guessed at.
export function boardsFor(missing: Part[], { kerf, trim }: Pick<Stock, 'kerf' | 'trim'>, length: number) {
  const room = length - 2 * trim
  const work = startWork()
  const boards: Omit<Blank, 'id'>[] = []
  const tooLong: Part[] = []
  for (const parts of grouped(missing)) {
    const pieces = parts.filter((p) => Math.abs(p.length - room) < 1e-8 || p.length + kerf <= room + 1e-8)
    tooLong.push(...parts.filter((p) => !pieces.includes(p)))
    if (!pieces.length) continue
    const total = pieces.reduce((n, p) => n + p.length, 0)
    let count = Math.max(1, Math.ceil(total / room - 1e-8))
    const limit = longestFirst(pieces, room, kerf)
    while (count < limit && pack(pieces, Array(count).fill(room), kerf, work).left.length) count++
    const { material, width, thickness } = parts[0]
    for (let i = 0; i < count; i++)
      boards.push({ source: 'buy', material: material.trim(), length, width, thickness, grain: 'length' })
  }
  return { boards, tooLong }
}

function longestFirst(pieces: Part[], room: number, kerf: number) {
  const left: number[] = []
  for (const { length } of [...pieces].sort((a, b) => b.length - a.length)) {
    const i = left.findIndex((n) => Math.abs(n - length) < 1e-8 || n + 1e-8 >= length + kerf)
    if (i < 0) left.push(room - length - kerf)
    else left[i] -= length + kerf
  }
  return left.length
}

export function toBuy({ stock }: Design) {
  const boards = stock?.boards.filter((b) => b.source === 'buy') ?? []
  return grouped(boards).flatMap((group) => {
    const sizes = new Map<string, { blank: Blank; ids: string[] }>()
    for (const blank of group) {
      const key = blank.length.toFixed(8) + blank.grain
      const row = sizes.get(key) ?? { blank, ids: [] }
      row.ids.push(blank.id)
      sizes.set(key, row)
    }
    return [...sizes.values()]
  })
}
