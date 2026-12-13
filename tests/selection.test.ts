import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, rotatePart, resolve } from '../src/design'
import { size } from '../src/model'
import { alignParts, pasteGroup, translate } from '../src/selection'
import { parseDesignJson } from '../src/designJson'
import { frontDrag } from '../src/drawing/axis'
import { camera } from '../src/drawing/camera'
import { exampleJSON } from '../src/designPrompt'

test('moving an anchored group once does not double-count a moving parent', () => {
  const d = example()
  const after = translate(d, ['A01', 'A02'], { x: 1 / 16, y: -1 / 16, z: 1 / 25.4 })
  for (let i = 0; i < 3; i++) {
    assert.equal(after.parts[i].x, d.parts[i].x + 1 / 16)
    assert.equal(after.parts[i].y, d.parts[i].y - 1 / 16)
    assert.ok(Math.abs(after.parts[i].z - d.parts[i].z - 1 / 25.4) < 1e-9)
    assert.deepEqual(after.parts[i].anchors, d.parts[i].anchors)
  }
  assert.deepEqual(d.parts[3], after.parts[3])
})
test('all six alignments use the extents of the rotated selection and preserve links', () => {
  const d = example()
  d.parts[1] = rotatePart(d.parts[1], 'z')
  const base = resolve(d)
  const ids = ['A01', 'A02', 'A03']
  for (const axis of ['x', 'y'] as const)
    for (const edge of [0, 0.5, 1] as const) {
      const before = base.parts.slice(0, 3)
      const min = Math.min(...before.map((p) => p[axis]))
      const max = Math.max(...before.map((p) => p[axis] + size(p)[axis]))
      const next = alignParts(base, ids, axis, edge)
      for (const p of next.parts.slice(0, 3))
        assert.ok(Math.abs(p[axis] + size(p)[axis] * edge - (min + (max - min) * edge)) < 1e-8)
      assert.equal(next.parts[1].anchors?.x?.target, 'A01')
    }
})
test('group copies keep internal anchors without following the originals', () => {
  const d = example()
  const next = pasteGroup(d, d.parts.slice(0, 2), 1)
  const [panel, shelf] = next.parts.slice(-2)
  assert.equal(shelf.anchors?.x?.target, panel.id)
  assert.equal(shelf.x, d.parts[1].x + 1 / 16)
  assert.notEqual(panel.id, d.parts[0].id)
})
test('direct three-quarter drag is parallel to the front plane', () => {
  const start = { x: 0, y: 0, z: 3 }
  const { project } = camera('Three-quarter')
  const { x, y } = project({ x: 1, y: -2, z: 0 })
  assert.deepEqual(frontDrag(start, 'in', x, y), { x: 1, y: -2, z: 3 })
})
test('import accepts a single fenced block, guides URL pastes and reports multiple bad boards', () => {
  assert.deepEqual(parseDesignJson('```json\n' + exampleJSON + '\n```'), parseDesignJson(exampleJSON))
  assert.throws(() => parseDesignJson('https://example.com/table'), /Copy AI prompt/)
  const raw = JSON.parse(exampleJSON)
  raw.parts[0].width = -1
  raw.parts[1].thickness = 0
  assert.throws(() => parseDesignJson(JSON.stringify(raw)), /shelf.width[\s\S]*back.thickness/)
})
