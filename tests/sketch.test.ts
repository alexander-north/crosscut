import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, rotatePart } from '../src/design'
import { partFrame, size, type Design } from '../src/model'
import { camera, normal } from '../src/drawing/camera'
import { boxes } from '../src/drawing/geometry'
import { contact, contactTargets } from '../src/drawing/contact'
import {
  extend,
  pencilPoint,
  pencilSnap,
  rectangle,
  resizeSnap,
  sketchDesign,
  surface,
} from '../src/drawing/sketchGeometry'
import { exportDesignJson } from '../src/exportDesign'
import { parseDesignJson } from '../src/designJson'

const empty: Design = { title: 'Test', unit: 'in', parts: [] }
const start = { x: 5, y: 6, z: 7 }
const end = { x: 1, y: 2, z: 3 }
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b)

test('pencil uses exact projected corners in every plane without changing an established depth', () => {
  const board = { ...example().parts[0], x: 0.013, y: 1.007, z: -0.43 }
  for (const view of ['Front', 'Back', 'Top', 'Underside', 'Side'] as const) {
    const q = camera(view).project(board)
    const cursor = { x: q.x + 0.04, y: q.y - 0.03 }
    const objects = boxes([board], view)
    const hit = pencilSnap(view, cursor, 'mm', 100, objects, { ...start, [normal[view]]: 3.75 })
    assert.equal(hit.snapped, true)
    const p = camera(view).project(hit.point)
    close(p.x, q.x)
    close(p.y, q.y)
    close(hit.point[normal[view]], 3.75)
    assert.equal(pencilSnap(view, cursor, 'mm', 400, objects).snapped, false)
    assert.equal(pencilSnap(view, cursor, 'mm', 100, []).snapped, false)
  }
})

test('opposite corner matches an offset board width without changing length or depth', () => {
  const board = { ...example().parts[0], length: 8, width: 2.013 }
  const objects = boxes([board], 'Front')
  for (const sign of [-1, 1]) {
    const first = { x: 10, y: 5, z: 1.23 }
    const cursor = { x: 13.52, y: -(5 + sign * 2.07) }
    const hit = pencilSnap('Front', cursor, 'in', 100, objects, first)
    assert.equal(hit.snapped, true)
    const part = rectangle(empty, 'Front', first, hit.point, hit.spans)!
    assert.equal(part.width, board.width)
    close(part.length, 3.5)
    close(part.z, first.z)
    assert.equal(pencilSnap('Front', cursor, 'in', 100, [], first).snapped, false)
    assert.equal(pencilSnap('Front', cursor, 'in', 100, objects).snapped, false)
    assert.equal(pencilSnap('Front', cursor, 'in', 200, objects, first).snapped, false)
  }
})

test('second point follows the projected edge beyond the board in Top view', () => {
  const board = { ...example().parts[0], length: 8.013 }
  const first = { x: 2, y: 10, z: 4 }
  const hit = pencilSnap('Top', { x: 8.07, y: 7.5 }, 'in', 100, boxes([board], 'Top'), first)
  assert.equal(hit.snapped, true)
  close(hit.point.x, board.length)
  close(hit.point.y, 10)
  close(hit.point.z, 7.5)
})

test('pencil snaps only the constrained coordinate along a straight edge', () => {
  const board = { ...example().parts[0], x: 1.013 }
  const hit = pencilSnap('Front', { x: 1.04, y: -2.07 }, 'in', 100, boxes([board], 'Front'))
  assert.equal(hit.snapped, true)
  close(hit.point.x, board.x)
  close(hit.point.y, 2.0625)
})

test('resize snaps either end to exact edges, ignores itself and falls back to grid', () => {
  const part = { ...example().parts[0], x: 0, length: 8 }
  const target = { ...part, id: 'B', x: -2.013, length: 14.026, y: 12 }
  const targets = boxes([part, target], 'Front')
  const face = { part, axis: 'x' as const, sign: 1 }
  const right = resizeSnap(face, 3.92, 'in', 100, targets)
  assert.equal(right.snapped, true)
  close(extend(face, right.amount).length, 12.013)
  const left = { ...face, sign: -1 }
  const adjusted = extend(left, resizeSnap(left, 2.04, 'in', 100, targets).amount)
  close(adjusted.x, target.x)
  close(adjusted.x + adjusted.length, 8)
  assert.deepEqual(resizeSnap(face, 3.92, 'in', 100, []), { amount: 3.9375, snapped: false })
  assert.equal(resizeSnap(face, 0.08, 'in', 100, targets).snapped, false)
})

test('every sketch plane inverts the camera and creates one outward grid step', () => {
  for (const view of ['Front', 'Back', 'Top', 'Underside', 'Side'] as const) {
    const { project, eye } = camera(view)
    const axis = normal[view]
    const p = pencilPoint(view, project(end), 'in', start[axis])
    assert.deepEqual(p, { ...end, [axis]: start[axis] })
    const board = rectangle(empty, view, start, p)!
    assert.deepEqual(size(board), { x: 4, y: 4, z: 4, [axis]: 1 / 16 })
    assert.equal(board[axis], start[axis] + Math.min(0, eye[axis]) / 16)
    assert.equal(rectangle(empty, view, start, start), undefined)
    const design = sketchDesign(empty, board)
    assert.deepEqual(parseDesignJson(exportDesignJson(design)), design)
  }
})

test('surface placement keeps off-grid depth when visible coordinates snap to mm', () => {
  const part = { ...example().parts[0], z: 0.013 }
  const z = surface(part, 'Front', { x: 1, y: 1, z: 0 })!
  close(z, 1.013)
  assert.equal(surface(part, 'Top', { x: -1, y: 1, z: 1 }), undefined)
  const first = pencilPoint('Front', { x: 1, y: -1 }, 'mm', z)
  close(first.x, 25 / 25.4)
  const board = rectangle({ ...empty, unit: 'mm' }, 'Front', first, end)!
  close(board.z, z)
  close(board.thickness, 1 / 25.4)
})

test('Side sketch above a base bears on its top and stays flush during a magnetic drag', () => {
  const base = {
    ...example().parts[0],
    orientation: 'zyx' as const,
    length: 8,
    width: 1.875,
    thickness: 0.75,
  }
  const design = { ...empty, parts: [base] }
  const objects = boxes([base], 'Side')
  const first = { x: base.thickness, y: base.width, z: 1 }
  const last = { ...first, y: first.y + 5.9375, z: 1.5625 }
  const post = rectangle(design, 'Side', first, last, {}, objects)!
  assert.equal(post.x + post.thickness, base.thickness)
  assert.equal(post.y, base.width)
  const moved = contact(post, { x: post.x, y: 2, z: 3 }, contactTargets(post, [base]), 'in', 8 / 68)
  assert.deepEqual(moved, { x: post.x, y: base.width, z: 3 })
  const stacked = rectangle(design, 'Side', first, { ...last, y: 1 }, {}, objects)!
  assert.equal(stacked.x, base.thickness)
  assert.equal(rectangle(design, 'Side', first, last)!.x, base.thickness)
})

test('extension replaces a linked board, fixes the opposite face and preserves undo input', () => {
  const before = example()
  const shelf = before.parts[1]
  const next = sketchDesign(before, extend({ part: shelf, axis: 'z', sign: -1 }, 2))
  assert.equal(next.parts.length, before.parts.length)
  assert.equal(next.parts[1].id, shelf.id)
  assert.equal(next.parts[1].width, 6)
  assert.equal(next.parts[1].z, -6)
  assert.equal(shelf.width, 4)
  assert.equal(shelf.z, -4)
  const longer = sketchDesign(before, extend({ part: before.parts[0], axis: 'x', sign: 1 }, 4))
  assert.equal(longer.parts[1].x, shelf.x + 2)
  assert.throws(() => sketchDesign(before, extend({ part: shelf, axis: 'z', sign: 1 }, -4)))
})

test('rotated extensions keep the opposite local face fixed', () => {
  const part = rotatePart(example().parts[0], 'y')
  const next = extend({ part, axis: 'x', sign: 1 }, 3)
  const origin = { x: 0, y: 0, z: 0 }
  const a = partFrame(part).transform(origin),
    b = partFrame(next).transform(origin)
  for (const key of ['x', 'y', 'z'] as const) close(a[key], b[key])
  assert.equal(next.length, part.length + 3)
})
