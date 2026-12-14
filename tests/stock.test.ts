import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/design'
import { allocate, assembly, rememberCuts, type Blank, type Stock } from '../src/stock'
import { parseDesignJson } from '../src/designJson'
import { exportDesignJson } from '../src/exportDesign'

const board = example().parts[0]
const blank: Blank = {
  id: 'S1',
  source: 'offcut',
  material: 'pine',
  width: 10,
  length: 64,
  thickness: 1,
  grain: 'length',
}
const stock: Stock = { kerf: 0.125, trim: 0.5, boards: [blank] }
test('both trims, exact final fits and shortages exclude reference and hardware', () => {
  const { runs, missing } = allocate(example().parts, stock)
  assert.deepEqual(
    missing.map((m) => m.part.id),
    ['A02', 'A03'],
  )
  assert.deepEqual(runs[0].cuts, [{ id: 'A01', start: 0.5, end: 63.5, loss: 0, length: 63 }])
  assert.equal(runs[0].left, 0)
  for (const length of [63.9375, 64.0625]) {
    const plan = allocate([board], { ...stock, boards: [{ ...blank, length }] })
    assert.match(plan.missing[0].reason, /short/)
  }
})
test('cut positions include kerf once per actual cut', () => {
  const { runs } = allocate([board, { ...board, id: 'Z', length: 8 }], {
    ...stock,
    boards: [{ ...blank, length: 80 }],
  })
  assert.deepEqual(
    runs[0].cuts.map((c) => [c.start, c.end, c.loss]),
    [
      [0.5, 63.5, 0.125],
      [63.625, 71.625, 0.125],
    ],
  )
  assert.equal(runs[0].left, 7.75)
})
test('cross grain stock exchanges the usable run and cross section without changing thickness', () => {
  const fits = (b: Partial<Blank>) =>
    !allocate([board], { ...stock, boards: [{ ...blank, ...b }] }).missing.length
  assert.ok(fits({ grain: 'width', width: 64, length: 10 }))
  for (const b of [
    { material: 'ash' },
    { thickness: 2 },
    { width: 9 },
    { width: 12 },
    { grain: 'width' as const },
  ])
    assert.ok(!fits(b))
})
test('keep feasible allocations but repack when it prevents a shortage', () => {
  const second = { ...blank, id: 'S2', length: 10 }
  const plan = { ...stock, boards: [{ ...blank, order: ['small'] }, second] }
  const small = { ...board, id: 'small', length: 8 }
  assert.equal(allocate([small], plan).runs[0].cuts.length, 1)
  const { runs, missing } = allocate([small, board], plan)
  assert.equal(missing.length, 0)
  assert.deepEqual(
    runs.map((r) => r.cuts[0].id),
    ['A01', 'small'],
  )
})
test('portable plans preserve actual measurements and reject broken stock entries', () => {
  const design = rememberCuts({ ...example(), stock, unit: 'mm' })
  const json = exportDesignJson(design)
  assert.deepEqual(parseDesignJson(json).stock, design.stock)
  for (const patch of [
    { kerf: -1 },
    { trim: 32 },
    { boards: [blank, blank] },
    { boards: [{ ...blank, grain: 'auto' }] },
  ]) {
    assert.throws(() =>
      parseDesignJson(JSON.stringify({ ...JSON.parse(json), stock: { ...stock, ...patch } })),
    )
  }
})
test('assembly orders attachment targets before dependents and omits references', () => {
  const steps = assembly(example().parts.reverse())
  assert.equal(steps[0].id, 'A01')
  assert.equal(steps.filter((p) => p.kind === 'hardware').length, 3)
  assert.equal(steps.length, 6)
})

test('the 64-inch example exposes a shortage when the shelf gets thicker', () => {
  const json = readFileSync(new URL('../public/stock-backboard.example.json', import.meta.url), 'utf8')
  const d = parseDesignJson(json)
  assert.equal(allocate(d.parts, d.stock!).missing.length, 0)
  assert.equal(d.stock!.kerf, 0.125)
  const input = JSON.parse(json)
  input.parts[1].thickness = 2
  const changed = parseDesignJson(JSON.stringify(input))
  assert.deepEqual(
    allocate(changed.parts, changed.stock!).missing.map((m) => m.part.id),
    ['A02'],
  )
  input.stock.boards[1].length = '5 mm'
  assert.throws(() => parseDesignJson(JSON.stringify(input)))
})
