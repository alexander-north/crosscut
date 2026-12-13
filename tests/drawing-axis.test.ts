import test from 'node:test'
import assert from 'node:assert/strict'
import { axes, boxes, extent } from '../src/drawing/geometry'
import { axisDrag, axisVector } from '../src/drawing/axis'
import { contact, contactTargets } from '../src/drawing/contact'
import { drawingBounds } from '../src/drawing/HiddenLines'
import { example } from '../src/design'
import { snap } from '../src/units'

test('world-axis handles invert foreshortening and ignore perpendicular movement', () => {
  const point = { x: 1/3, y: -1/5, z: -7/9 }
  for (const axis of axes) {
    const {x,y} = axisVector(axis)
    assert.deepEqual(axisDrag(point,axis,'in',-y,x),point)
    for (const distance of [2.51,-4.2]) for (const unit of ['in','mm'] as const) {
      const result = axisDrag(point,axis,unit,distance*x-y,distance*y+x)
      assert.deepEqual(result,{...point,[axis]: snap(point[axis]+distance,unit)})
    }
  }
})

test('world handles use the displayed orientation', () => {
  assert.ok(axisVector('x').x>0 && axisVector('x').y>0)
  assert.ok(axisVector('y').x===0 && axisVector('y').y<0)
  assert.ok(axisVector('z').x<0 && axisVector('z').y>0)
})

test('hidden geometry never anchors a drag and does not mask indirect dependents', () => {
  const [panel,shelf,inside] = example().parts
  const child = {...inside,anchors:{x:{target:shelf.id,from:0,to:0,offset:0} as const}}
  assert.deepEqual(contactTargets(panel,[panel,child],[shelf]),[])
  const targets = contactTargets(shelf,[shelf],[panel])
  const v = axisVector('z')
  const desired = axisDrag(shelf,'z','in',-5*v.x,-5*v.y)
  assert.equal(contact(shelf,desired,targets,'in'),null)
  assert.deepEqual(contact(shelf,desired,contactTargets(shelf,[panel,shelf]),'in'),
    {x:shelf.x,y:shelf.y,z:shelf.z})
})

test('fit uses a visible assembly ahead of huge hidden objects and handles all-hidden designs', () => {
  const [panel] = example().parts
  const reference = {...panel,id:'ref',length:1e6,kind:'reference' as const}
  const near = boxes([panel],'Three-quarter')
  const huge = boxes([reference],'Three-quarter')
  assert.deepEqual(drawingBounds(near,huge),extent(near))
  assert.deepEqual(drawingBounds([],huge),extent(huge))
  assert.deepEqual(drawingBounds([],[...near,...huge]),extent(near))
})
