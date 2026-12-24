import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, resolve, move } from '../src/design'
import { change, readRows, instruction, without } from '../src/parts'
import { size } from '../src/model'
import { format, measure, parseLength, parseEdit, snap } from '../src/units'
import { groupParts } from '../src/paper/rows'

test('desk panels and shelf anchors use a common physical origin', () => {
  const [panel, rear, inside] = example().parts
  assert.deepEqual(size(panel), { x: 63, y: 10, z: 1 })
  assert.deepEqual(size(rear), { x: 63, y: 1, z: 4 })
  assert.deepEqual(size(inside), { x: 62, y: 1, z: 7 })
  assert.equal(inside.x, 0.5)
  assert.equal(inside.z, 1)
  assert.equal(rear.z + size(rear).z, 0)
  assert.equal(rear.y, inside.y)
  assert.equal(10 - (rear.y + 1), 6 + 11 / 16)
})
test('a deeper rear shelf grows away from the panel, never into it', () => {
  const d = example()
  const updated = change(d, { ...d.parts[1], width: 4.5 })
  assert.equal(updated.parts[1].z, -4.5)
  assert.equal(updated.parts[1].width, 4.5)
  assert.deepEqual(
    updated.parts.filter((p) => p.id !== 'A02'),
    d.parts.filter((p) => p.id !== 'A02'),
  )
  assert.equal(groupParts(updated.parts).length, 4)
  assert.equal(groupParts(updated.parts)[3].ids.length, 3)
  assert.equal(format(4.5, 'mm'), '114.3 mm')
  assert.deepEqual(resolve(JSON.parse(JSON.stringify({ ...updated, unit: 'mm' }))).parts, updated.parts)
})
test('units support fractional input and explicit override without rounding the model', () => {
  for (const [s, n] of [
    ['4 1/2', 4.5],
    ['4-1/2', 4.5],
    ['4½', 4.5],
    ['-1/8', -0.125],
    ['.125', 0.125],
    ['25.4 mm', 1],
    ['2.54cm', 1],
  ] as const)
    assert.equal(parseLength(s, 'in'), n)
  assert.equal(parseLength('4 1/2″', 'mm'), 4.5)
  assert.equal(measure(7 / 3, 'in'), '2 21/64')
  assert.equal(measure(-0.0625, 'in'), '-1/16')
  for (const s of ['', '1/0', '3x4', '2 /', '1.2.3', '1+3'])
    assert.equal(Number.isFinite(parseLength(s, 'in')), false)
})
test('reject invalid dimensions and cyclic attachments atomically', () => {
  const d = example()
  const [panel, shelf] = d.parts
  assert.throws(
    () => change(d, { ...panel, anchors: { x: { from: 0, to: 0, target: shelf.id, offset: 0 } } }),
    /circular/,
  )
  assert.throws(() => change(d, { ...shelf, width: 0 }))
  assert.throws(() => change(d, { ...panel, length: Infinity }))
  assert.throws(() => change(d, { ...panel, x: NaN }))
  assert.deepEqual(d, example())
  assert.deepEqual(resolve(without(d, panel.id)).parts[0].y, shelf.y)
})
test('position and offset changes propagate precisely on all linked axes', () => {
  const d = example()
  const next = change(d, move(d.parts[0], { x: 2, y: 1, z: 3 }))
  for (const i of [1, 2]) {
    assert.equal(next.parts[i].x, d.parts[i].x + 2)
    assert.equal(next.parts[i].y, d.parts[i].y + 1)
    assert.equal(next.parts[i].z, d.parts[i].z + 3)
  }
  const shifted = change(next, move(next.parts[1], { x: 7 }))
  assert.equal(shifted.parts[1].anchors?.x?.offset, 5)
})
test('reviewed paste is all-or-nothing, preserving explicit measurements', () => {
  const d = example()
  const updated = readRows('Rail,36,3 1/2,3/4,Oak,2\nStile\t610mm\t2\t1\tPine', d)
  assert.equal(updated.parts.length, d.parts.length + 3)
  assert.equal(updated.parts.at(-1)?.length, 610 / 25.4)
  assert.deepEqual(groupParts(updated.parts).find((row) => row.part.name === 'Rail')?.ids, ['A04', 'A05'])
  assert.throws(() => readRows('A,1,1,1\nB,-1,2,3', d), /row 2/)
  assert.deepEqual(d, example())
})
test('instructions resolve ambiguous names before isolated edits', () => {
  const d = example()
  const cmd = instruction('move the shelf up two inches', d)
  assert.equal(cmd.matches.length, 2)
  const next = cmd.apply(cmd.matches[1])
  assert.equal(next.parts[2].y, d.parts[2].y + 2)
  assert.equal(next.parts[2].width, 7)
  assert.deepEqual(next.parts[1], d.parts[1])
  assert.throws(() => instruction('move rail left 2 in', d))
  assert.throws(() => instruction('resize shelf', d))
})
test('grid rounding is symmetric and never changes an existing measurement on unit conversion', () => {
  assert.equal(parseEdit('6.313', 'in'), 6.3125)
  assert.equal(format(6.313, 'in'), '≈6 5/16″')
  assert.equal(parseEdit('-3.3169', 'in'), -3.3125)
  assert.equal(parseEdit('-1/32', 'in'), -1 / 32)
  assert.equal(parseEdit('0.02', 'mm'), 0)
  assert.equal(parseEdit('12.64', 'mm'), 12.6 / 25.4)
  assert.equal(parseEdit('1/16 in', 'mm'), 1 / 16)
  assert.equal(format(0.005, 'in'), '<1/64″')
  for (const unit of ['in', 'mm'] as const)
    for (let i = -120; i < 150; i++) {
      const value = snap(i / 13, unit)
      assert.equal(parseEdit(measure(value, unit), unit), value)
    }
})
test('example clamp frames clear the panel and span the existing desk edge', () => {
  const [panel, , , clamp, , , desk] = example().parts
  assert.equal(clamp.z, panel.z + size(panel).z)
  assert.equal(clamp.z + clamp.gauge!, desk.z)
  assert.equal(clamp.y + size(clamp).y - clamp.gauge!, desk.y + size(desk).y)
})

test('text moves preserve the requested distance from a fractional starting position across units',()=>{
  const design=example()
  design.unit='mm'
  const cmd=instruction('move A02 up two inches',design)
  const next=cmd.apply(cmd.matches[0])
  assert.equal(next.parts[1].y-design.parts[1].y,2)
  assert.equal(next.parts[1].width,design.parts[1].width)
})
