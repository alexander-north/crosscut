import type { Design, Part } from './model'
import { pack, startWork } from './packing'

export interface Blank {
  id: string
  // 'buy' is planned stock that is not on hand yet.
  source: 'board' | 'offcut' | 'buy'
  material: string
  length: number
  width: number
  thickness: number
  grain: 'length' | 'width'
  // Hints from the last valid layout. Never trust them as a cut list.
  order?: string[]
}
export interface Stock {
  kerf: number
  trim: number
  boards: Blank[]
}
type Cut = { id: string; start: number; end: number; loss: number; length: number }
export type Run = { blank: Blank; span: number; across: number; cuts: Cut[]; left: number }
type Shortage = { part: Part; reason: string }

const eps = 1e-8
const equal = (a: number, b: number) => Math.abs(a - b) < eps
const material = (s: string) => s.trim().toLowerCase()
const matches = (r: Run, p: Part) =>
  material(r.blank.material) === material(p.material) &&
  equal(r.blank.thickness, p.thickness) &&
  equal(r.across, p.width)

const toBuy = (b: Blank) => Number(b.source === 'buy')

function arrange(parts: Part[], stock: Stock, keep: boolean) {
  const { kerf, trim } = stock
  const runs: Run[] = stock.boards.map((blank) => {
    const span = blank[blank.grain]
    const across = blank[blank.grain === 'length' ? 'width' : 'length']
    return { blank, span, across, cuts: [], left: Math.max(0, span - 2 * trim) }
  })
  const waiting = new Map(parts.filter((p) => p.kind === 'board').map((p) => [p.id, p]))
  const fits = (r: Run, p: Part) => equal(r.left, p.length) || r.left + eps >= p.length + kerf
  function place(r: Run, p: Part) {
    const start = r.span - trim - r.left
    const loss = equal(r.left, p.length) ? 0 : kerf
    r.cuts.push({ id: p.id, start, end: start + p.length, length: p.length, loss })
    r.left = Math.max(0, r.left - p.length - loss)
    if (r.left < eps) r.left = 0
    waiting.delete(p.id)
  }
  if (keep)
    for (const r of runs)
      for (const id of r.blank.order ?? []) {
        const part = waiting.get(id)
        if (part && matches(r, part) && fits(r, part)) place(r, part)
      }
  const missing: Shortage[] = []
  for (const part of [...waiting.values()].sort((a, b) => b.length - a.length)) {
    const compatible = runs.filter((r) => matches(r, part))
    const best = compatible.filter((r) => fits(r, part)).sort((a, b) => toBuy(a.blank) - toBuy(b.blank) || a.left - b.left)[0]
    if (best) place(best, part)
    else
      missing.push({
        part,
        reason: !runs.some((r) => material(r.blank.material) === material(part.material))
          ? 'No matching material'
          : !compatible.length
            ? 'Check thickness, width and grain'
            : 'Too short after trim, cuts and kerf',
      })
  }
  return { runs, missing }
}

export function allocate(parts: Part[], stock: Stock) {
  const plan = greedy(parts, stock)
  return plan.missing.length ? regroup(parts, stock, plan) : plan
}
function greedy(parts: Part[], stock: Stock) {
  const kept = arrange(parts, stock, true)
  if (!kept.missing.length || !stock.boards.some((b) => b.order?.length)) return kept
  const fresh = arrange(parts, stock, false)
  return fresh.missing.length < kept.missing.length ? fresh : kept
}

// Longest-first can strand a piece that another grouping would fit. Try a few
// fixed groupings of each short section and use one only if it places more.
function regroup(parts: Part[], stock: Stock, plan: ReturnType<typeof arrange>) {
  const work = startWork()
  const runs = [...plan.runs]
  let missing = plan.missing
  const boards = parts.filter((p) => p.kind === 'board')
  for (const { part } of plan.missing) {
    if (!missing.some((m) => m.part === part)) continue
    const same = (p: Part) =>
      material(p.material) === material(part.material) &&
      equal(p.thickness, part.thickness) &&
      equal(p.width, part.width)
    const at = plan.runs.flatMap((run, i) => (matches(run, part) ? [i] : []))
    if (!at.length) continue
    const room = (i: number) => Math.max(0, plan.runs[i].span - 2 * stock.trim)
    const pieces = boards.filter(same)
    const usable = pieces.filter((p) => at.some((i) => p.length <= room(i) + eps))
    let short = missing.filter((m) => same(m.part)).length
    const attempt = (order: number[], take: string[][]) => {
      const blanks = order.map((i, n) => ({ ...stock.boards[i], order: take[n] }))
      const next = arrange(pieces, { ...stock, boards: blanks }, true)
      if (next.missing.length >= short) return
      short = next.missing.length
      order.forEach((i, n) => (runs[i] = { ...next.runs[n], blank: stock.boards[i] }))
      missing = [...missing.filter((m) => !same(m.part)), ...next.missing]
    }
    for (const direction of [1, -1]) {
      if (!short) break
      const order = [...at].sort(
        (a, b) =>
          toBuy(stock.boards[a]) - toBuy(stock.boards[b]) || direction * (room(a) - room(b)) || a - b,
      )
      attempt(order, pack(usable, order.map(room), stock.kerf, work).cuts)
    }
    if (!short) continue
    // Short pieces first places the most when there is not enough for all.
    const shortest = [...usable].sort((a, b) => a.length - b.length).map((p) => p.id)
    attempt(at, at.map(() => shortest))
  }
  return { runs, missing: missing.sort((a, b) => b.part.length - a.part.length) }
}

export function rememberCuts(design: Design): Design {
  if (!design.stock) return design
  const { runs } = allocate(design.parts, design.stock)
  const boards = runs.map((r) => ({ ...r.blank, order: r.cuts.map((c) => c.id) }))
  return { ...design, stock: { ...design.stock, boards } }
}

// Parent parts come first, even if the document uses forward references.
export function assembly(parts: Part[]) {
  const map = new Map(parts.map((p) => [p.id, p]))
  const steps: Part[] = []
  const seen = new Set<string>()
  function visit(p: Part) {
    if (seen.has(p.id)) return
    seen.add(p.id)
    for (const a of Object.values(p.anchors ?? {})) {
      const parent = a && map.get(a.target)
      if (parent) visit(parent)
    }
    if (p.kind !== 'reference') steps.push(p)
  }
  for (const p of parts) if (p.kind === 'board') visit(p)
  for (const p of parts) if (p.kind === 'hardware') visit(p)
  return steps
}
