import { test } from 'node:test'
import assert from 'node:assert/strict'
import { axes, example, resolve, rotatePart } from '../src/design'
import { partFrame, size, type Part } from '../src/model'
import { change } from '../src/parts'
import { exportDesignJson } from '../src/exportDesign'
import { parseDesignJson } from '../src/designJson'

function sameCenter(before: Part, after: Part) {
  for (const a of axes) assert.ok(Math.abs(partFrame(before).center[a] - partFrame(after).center[a]) < 1e-10)
}

test('turns preserve an attached centre, including min, middle and max edge offsets across export', () => {
  let d = example()
  const start = d.parts[2]
  for (const step of ['x', '-z', 'y', 'x', 'reset'] as const) {
    d = change(d, rotatePart(d.parts[2], step))
    d = parseDesignJson(exportDesignJson(d))
    sameCenter(start, d.parts[2])
    for (const k of ['length', 'width', 'thickness'] as const) assert.equal(d.parts[2][k], start[k])
  }
  assert.deepEqual(size(d.parts[2]), size(start))
  assert.equal(d.parts[2].rotation, undefined)
})
test('an unanchored parent turns in place and its child follows the new envelope', () => {
  const d = example(),
    parent = d.parts[0]
  const next = change(d, rotatePart(parent, 'y'))
  sameCenter(parent, next.parts[0])
  assert.notEqual(d.parts[2].z, next.parts[2].z)
  assert.equal(next.parts[2].z, next.parts[0].z + size(next.parts[0]).z)
  assert.equal(parent.rotation, undefined)
})
test('inverse pairs and complete revolutions cancel even after a different world turn', () => {
  for (const axis of axes) {
    const start = rotatePart(example().parts[1], 'z')
    let p = start
    for (let n = 0; n < 8; n++) p = rotatePart(p, axis)
    sameCenter(p, start)
    assert.deepEqual(p.rotation, start.rotation)
    assert.equal(rotatePart(p, '-z').rotation, undefined)
  }
})
test('a projected span cannot mask invalid raw dimensions', () => {
  const d = example()
  d.parts[0] = rotatePart(d.parts[0], 'z')
  d.parts[0].length = 0
  assert.ok(size(d.parts[0]).x > 0)
  assert.throws(() => resolve(d), /dimensions/)
})
