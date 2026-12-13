import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, resolve } from '../src/design'
import { nextId, pastePart, without } from '../src/parts'
import { readFileSync } from 'node:fs'
import { parseDesignJson } from '../src/designJson'

test('copied shelves keep their measured size but no longer follow a parent', () => {
  const original = example()
  const [, source] = original.parts
  const pasted = pastePart(original, source, 1)
  const copy = pasted.parts.at(-1)!
  assert.equal(copy.id, 'A04')
  assert.equal(copy.name, 'Rear shelf copy')
  assert.equal(copy.x, source.x + 1 / 16)
  assert.equal(copy.y, source.y)
  assert.equal(copy.z, source.z)
  assert.equal(copy.anchors, undefined)
  assert.equal(copy.orientation, source.orientation)
  assert.deepEqual(pasted.parts.slice(0, -1), original.parts)
  const next = pastePart(pasted, source, 2)
  assert.equal(next.parts.at(-1)!.x, source.x + 1 / 8)
  assert.equal(next.parts.at(-1)!.id, 'A05')
})
test('a copied metric hardware preset preserves parameters through removal and paste', () => {
  const original = example()
  original.unit = 'mm'
  const hardware = original.parts[5]
  const remaining = without(original, hardware.id)
  const copy = pastePart(remaining, hardware, 1).parts.at(-1)!
  assert.notEqual(copy.id, hardware.id)
  assert.equal(copy.x, hardware.x + 1 / 25.4)
  assert.equal(copy.hardware, hardware.hardware)
  assert.equal(copy.gauge, hardware.gauge)
  assert.equal(copy.thickness, hardware.thickness)
})
test('imported IDs cannot confuse automatic IDs and references remain references', () => {
  const base = example().parts[0]
  const parts = ['A1e9', 'AInfinity', 'A01', 'a02', 'A999999999999999999'].map((id) => ({ ...base, id }))
  assert.equal(nextId(parts, 'board'), 'A03')
  const sample = parseDesignJson(readFileSync('public/design-v1.example.json', 'utf8'))
  const reference = sample.parts.find((p) => p.kind === 'reference')!
  const after = pastePart(sample, reference, 1)
  assert.equal(after.parts.at(-1)?.kind, 'reference')
  assert.deepEqual(resolve(after), after)
})
test('deleting an imported parent releases its dependents in place, without changing the undo snapshot', () => {
  const original = parseDesignJson(readFileSync('public/design-v1.example.json', 'utf8'))
  const child = original.parts.find((p) => p.id === 'shelf')!
  const result = resolve(without(original, 'back'))
  const released = result.parts.find((p) => p.id === child.id)!
  assert.deepEqual([released.x, released.y, released.z], [child.x, child.y, child.z])
  assert.equal(released.anchors?.x, undefined)
  assert.equal(child.anchors?.x?.target, 'back')
  assert.equal(original.parts.length, result.parts.length + 1)
})
