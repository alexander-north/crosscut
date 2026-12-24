import assert from 'node:assert/strict'
import { test } from 'node:test'
import { example } from '../src/design'
import type { Part } from '../src/model'
import { boardsFor, toBuy } from '../src/shopping'
import { allocate, rememberCuts, type Blank, type Stock } from '../src/stock'

const board = example().parts[0]
const parts = (lengths: number[], patch: Partial<Part> = {}) =>
  lengths.map((length, i): Part => ({ ...board, id: 'P' + i + (patch.material ?? ''), length, ...patch }))
const blank = (id: string, length: number, patch: Partial<Blank> = {}): Blank => ({
  id, source: 'board', material: 'Pine', grain: 'length', length, width: 10, thickness: 1, ...patch,
})
const stock = (lengths: number[], kerf = 0, trim = 0): Stock => ({
  kerf, trim, boards: lengths.map((n, i) => blank('S' + i, n)),
})

// Every run must be physically cuttable: in order, inside both trims, no overlap.
function check(all: Part[], plan: ReturnType<typeof allocate>, s: Stock) {
  const seen = plan.missing.map((m) => m.part.id)
  for (const run of plan.runs) {
    let at = s.trim
    for (const cut of run.cuts) {
      assert.ok(Math.abs(cut.start - at) < 1e-6)
      const end = cut.end + cut.loss
      assert.ok(end <= run.span - s.trim + 1e-6)
      assert.ok(cut.loss === s.kerf || Math.abs(end - (run.span - s.trim)) < 1e-6)
      at = end
      seen.push(cut.id)
    }
  }
  assert.deepEqual(seen.sort(), all.map((p) => p.id).sort())
}
// The plan before regrouping existed.
function longestFirst(all: Part[], s: Stock) {
  const left = s.boards.map((b) => b.length - 2 * s.trim)
  let missing = 0
  for (const { length } of [...all].sort((a, b) => b.length - a.length)) {
    const fits = left.map((n, i) => ({ n, i })).filter(({ n }) => Math.abs(n - length) < 1e-8 || n + 1e-8 >= length + s.kerf)
    const best = fits.sort((a, b) => a.n - b.n)[0]
    if (best) left[best.i] = Math.max(0, best.n - length - s.kerf)
    else missing++
  }
  return missing
}

test('parts that fill two boards exactly are not reported short', () => {
  const all = parts([48, 36, 30, 24, 24, 30])
  assert.equal(longestFirst(all, stock([96, 96])), 1)
  assert.equal(allocate(all, stock([96, 96])).missing.length, 0)
  const sawn = stock([97.25, 97.25], 0.125, 0.5)
  const plan = allocate(all, sawn)
  assert.equal(plan.missing.length, 0)
  check(all, plan, sawn)
  // The remembered order reproduces the same plan on the next edit.
  const design = rememberCuts({ title: '', unit: 'in', parts: all, stock: stock([96, 96]) })
  assert.deepEqual(rememberCuts(design), design)
})
test('regrouping never places fewer parts and is repeatable', () => {
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  for (let round = 0; round < 250; round++) {
    const all = parts(Array.from({ length: 2 + random(14) }, () => 4 + random(200) / 4))
    const s = stock(Array.from({ length: 1 + random(4) }, () => 40 + random(60)), random(3) / 16, random(3) / 8)
    const plan = allocate(all, s)
    check(all, plan, s)
    assert.ok(plan.missing.length <= longestFirst(all, s))
    assert.deepEqual(allocate(all, s), plan)
  }
})
test('sections stay separate and cross-grain rules are unchanged', () => {
  const all = [...parts([48, 36, 30, 24, 24, 30]), ...parts([50, 50], { material: 'Oak' })]
  const s = stock([96, 96])
  s.boards.push(blank('O', 96, { material: 'Oak' }), blank('W', 10, { width: 50, grain: 'width', material: 'Oak', }))
  assert.equal(allocate(all, s).missing.length, 0)
  s.boards.pop()
  assert.deepEqual(allocate(all, s).missing.map((m) => m.part.material), ['Oak'])
})
test('500 mixed parts stay within the work limit', () => {
  const all = parts(Array.from({ length: 500 }, (_, i) => 10 + ((i * 7919) % 5000) / 113))
  const s = stock(Array(150).fill(96.03), 0.093)
  allocate(all, s)
  const began = performance.now()
  const plan = allocate(all, s)
  const time = performance.now() - began
  check(all, plan, s)
  assert.ok(time < 1500, time + ' ms')
  const sections = all.map((p, i) => ({ ...p, width: 1 + i / 64 }))
  const each = performance.now()
  allocate(sections, { ...s, boards: sections.map((p, i) => blank('S' + i, 9, { width: p.width })) })
  assert.ok(performance.now() - each < 1500)
})
test('boards to buy cover every shortage that fits the chosen length', () => {
  const all = [...parts([48, 36, 30, 24, 24, 30]), ...parts([20], { width: 4 }), ...parts([120], { width: 6 })]
  const { boards, tooLong } = boardsFor(all, { kerf: 0, trim: 0 }, 96)
  assert.deepEqual(boards.map((b) => [b.source, b.width]), [['buy', 10], ['buy', 10], ['buy', 4]])
  assert.deepEqual(tooLong.map((p) => p.length), [120])
  const s = { kerf: 0, trim: 0, boards: boards.map((b, i) => ({ ...b, id: 'S' + i })) }
  assert.deepEqual(allocate(all, s).missing.map((m) => m.part.length), [120])
  const rows = toBuy({ title: '', unit: 'in', parts: all, stock: s })
  assert.deepEqual(rows.map((r) => r.ids), [['S0', 'S1'], ['S2']])
})
test('boards on hand are used before boards to buy', () => {
  const s = stock([96, 50])
  s.boards[1].source = 'buy'
  assert.equal(allocate(parts([48]), s).runs[0].cuts.length, 1)
})
