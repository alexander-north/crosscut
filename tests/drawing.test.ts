import assert from 'node:assert/strict'
import test from 'node:test'
import { type Part, type Point, type View, views } from '../src/model'
import { anchors, boxes, camera, dragged, extent } from '../src/drawing/geometry'

const board: Part = {
  id:'A', name:'Panel', kind:'board', material:'Oak', x:0, y:0, z:0,
  length:37, width:9, thickness:1.25, orientation:'xyz',
}

test('fixed orthographic extent follows actual board orientation', () => {
  const p: Part = { ...board, orientation:'xzy', x:-18, z:3 }
  for (const [view, width, height] of [
    ['Top', 37,9], ['Underside',37,9], ['Side',9,1.25],
    ['Front',37,1.25], ['Back',37,1.25],
  ] as const) {
    const b = extent(boxes([p],view))
    assert.equal(b.right-b.left,width)
    assert.equal(b.bottom-b.top,height)
  }
})

test('a measured drag keeps the hidden coordinate exactly and uses the correct signs', () => {
  const start = { x:1/4,y:3/4,z:-1/8 }
  const expected: Record<View, Point> = {
    Top:{ x:start.x+3, y:start.y, z:start.z+2 },
    Underside:{ x:start.x+3, y:start.y, z:start.z-2 },
    Side:{ x:start.x, y:start.y-2, z:start.z-3 },
    Front:{ x:start.x+3, y:start.y-2, z:start.z },
    Back:{ x:start.x-3, y:start.y-2, z:start.z },
    'Three-quarter':start,
  }
  for (const view of views) {
    const end = dragged(start,view,'in',3,2)
    assert.deepEqual(end, expected[view], view)
    if (view === 'Three-quarter') continue
    const {project} = camera(view)
    assert.equal(project(end).x-project(start).x,3)
    assert.equal(project(end).y-project(start).y,2)
  }
})

test('snapping rounds changed coordinates to absolute grid lines in the displayed unit', () => {
  const p = {x:1/3,y:1/7,z:0}
  assert.deepEqual(dragged(p,'Top','mm',1.2/25.4,-1.75/25.4),
    {x:10/25.4,y:p.y,z:-2/25.4})
  assert.deepEqual(dragged(p,'Top','in',1/32,-1/32),{x:6/16,y:p.y,z:-1/16})
  assert.deepEqual(dragged(p,'Top','in',0,-1/32),{x:p.x,y:p.y,z:-1/16})
  assert.deepEqual(dragged(p,'Side','mm',0,-2/25.4),{x:p.x,y:6/25.4,z:0})
})

test('painter order and printable leaders follow visibility, independent of input order', () => {
  const rear = {...board,id:'R',z:-1.25}
  const front = {...board,id:'F',z:1.25}
  for (const parts of [[board,front,rear],[front,rear,board]]) {
    const elevation = boxes(parts,'Front')
    assert.deepEqual(elevation.map(b=>b.part.id),['R','A','F'])
    assert.deepEqual(anchors(elevation).map(b=>b.id),['F'])
    assert.deepEqual(anchors(boxes(parts,'Back')).map(b=>b.id),['R'])
    assert.equal(anchors(boxes(parts,'Three-quarter')).length,3)
  }
})

test('a thin piece on a long board paints last even when its center is farther away', () => {
  const strip = {...board, id:'B', length:1, z:board.thickness}
  assert.deepEqual(boxes([strip,board],'Three-quarter').map(b=>b.part.id),['A','B'])
})

test('a reference always renders behind the assembly and does not cover its labels', () => {
  const desk: Part = {...board,id:'D',kind:'reference',z:10}
  const objects = boxes([board,desk],'Front')
  assert.deepEqual(objects.map(b=>b.part.id),['D','A'])
  assert.deepEqual(anchors(objects).map(b=>b.id),['A'])
})
