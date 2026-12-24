import assert from 'node:assert/strict'
import { test } from 'node:test'
import { example, resolve } from '../src/design'
import { parseDesignJson } from '../src/designJson'
import { boxes } from '../src/drawing/geometry'
import { contact, contactTargets } from '../src/drawing/contact'
import { exportDesignJson } from '../src/exportDesign'
import { printDimension } from '../src/paper/rows'
import { change, readRows } from '../src/parts'
import { translate } from '../src/selection'
import { approximate, format, measure, parseEdit, parseLength, precise, readField, rounding } from '../src/units'

test('plywood and blade sizes survive entry, display and print', () => {
  for (const [raw, value] of [
    ['23/32', 23 / 32],
    ['15/32', 15 / 32],
    ['3/32', 3 / 32],
    ['63 5/64', 63 + 5 / 64],
  ] as const) {
    assert.equal(parseEdit(raw, 'in'), value)
    assert.equal(measure(value, 'in'), raw)
    assert.deepEqual(printDimension(value, 'in'), { size: raw + '″' })
  }
  assert.equal(parseEdit('18.5', 'mm'), 18.5 / 25.4)
  assert.equal(format(18.5 / 25.4, 'mm'), '18.5 mm')
  // The same size seen in inches is marked as rounded and prints exactly.
  assert.equal(format(18.5 / 25.4, 'in'), '≈47/64″')
  assert.equal(printDimension(18.5 / 25.4, 'in').size, '18.5 mm')
})
test('every shown value parses back to the kept value in either unit', () => {
  for (const unit of ['in', 'mm'] as const)
    for (let i = -900; i < 900; i++) {
      const value = precise(i / 77, unit)
      assert.equal(parseEdit(measure(value, unit), unit), value)
      assert.equal(approximate(value, unit), false)
    }
  // Whole millimetres match values saved by earlier versions bit for bit.
  for (let mm = 1; mm < 3000; mm++) assert.equal(parseEdit(mm + ' mm', 'in'), mm / 25.4)
})
test('an entry finer than the model says so', () => {
  assert.equal(parseEdit('0.7', 'in'), 45 / 64)
  assert.match(rounding('0.7', 'in'), /45\/64″/)
  assert.equal(rounding('23/32', 'in'), '')
  assert.equal(rounding('18.5 mm', 'in'), '')
  assert.equal(rounding('abc', 'in'), '')
})
test('feet and inches', () => {
  for (const [raw, inches] of [
    ["5'", 60],
    ['5 ft', 60],
    ['5ft', 60],
    ['1/2 ft', 6],
    ['1.5 feet', 18],
    [`4' 6"`, 54],
    [`4'6`, 54],
    [`4'-6 1/2"`, 54.5],
    ['4 ft 6½ in', 54.5],
    ['4′ 6″', 54],
    ['4’ 6”', 54],
    [`-1' 3"`, -15],
    [`6''`, 6],
    ['1 foot 23/32 in', 12 + 23 / 32],
  ] as const) {
    assert.equal(parseLength(raw, 'in'), inches, raw)
    assert.equal(parseLength(raw, 'mm'), inches, raw)
  }
  for (const raw of [`4' 14"`, "4' 6'", "'", "'6", 'ft', '4 ft x', `4' 20 mm`, `1/2' 3"`, "5'5'5", '4 foots'])
    assert.ok(Number.isNaN(parseLength(raw, 'in')), raw)
  assert.equal(parseLength('2 m', 'in'), 2 / 0.0254)
})
test('field errors name the field and unit', () => {
  const width = { key: 'width', label: 'Width', positive: true }
  assert.equal(readField(`1' 2"`, 'in', width), 14)
  for (const raw of ['abc', '0', '-4', '1/0', '']) assert.throws(() => readField(raw, 'in', width), /^Error: Width|Width needs/)
  assert.equal(readField('-4', 'mm', { key: 'x', label: 'X' }), -4 / 25.4)
})
test('older projects open and export unchanged, whatever grid their values used', () => {
  const old = example()
  old.parts[0].thickness = 0.7123456789
  old.parts[1].width = 101 / 25.4
  const saved = JSON.stringify(resolve(old))
  assert.equal(JSON.stringify(resolve(JSON.parse(saved))), saved)
  const portable = exportDesignJson(JSON.parse(saved))
  assert.equal(exportDesignJson(parseDesignJson(portable)), portable)
})
test('attached and touching parts stay flush at 1/64 inch, and nudges keep untouched values', () => {
  const [panel, shelf] = example().parts
  const design = change(example(), { ...panel, thickness: 23 / 32 })
  const inside = design.parts[2]
  assert.equal(inside.z, 23 / 32)
  const moved = translate(design, [shelf.id], { x: 1 / 16 })
  assert.equal(moved.parts[1].x - design.parts[1].x, 1 / 16)
  assert.equal(moved.parts[0].thickness, 23 / 32)
  const free = { ...shelf, id: 'F', anchors: undefined, x: 0, z: 3 }
  const targets = contactTargets(free, [design.parts[0], free])
  assert.equal(contact(free, { ...free, z: 0.8 }, targets, 'in', 0.2)?.z, 23 / 32)
  assert.equal(boxes([design.parts[0]], 'Side')[0].right - boxes([design.parts[0]], 'Side')[0].left, 23 / 32)
})
test('pasted rows and imported JSON keep the same precision as typing', () => {
  const design = { title: '', unit: 'in' as const, parts: [] }
  const [ply] = readRows(`Ply, 4' 6", 11 7/8, 23/32, "Oak, red", 1`, design).parts
  assert.deepEqual([ply.length, ply.width, ply.thickness, ply.material], [54, 11.875, 23 / 32, 'Oak, red'])
  const text = JSON.stringify({
    version: 1,
    unit: 'mm',
    parts: [{ id: 'A', length: 600, width: '23/32 in', thickness: 18.5 }],
    stock: { kerf: '3/32 in', trim: 2.4, boards: [] },
  })
  const { parts, stock } = parseDesignJson(text)
  assert.deepEqual([parts[0].width, parts[0].thickness], [23 / 32, 18.5 / 25.4])
  assert.deepEqual([stock!.kerf, stock!.trim], [3 / 32, 2.4 / 25.4])
})
