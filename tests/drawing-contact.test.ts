import assert from 'node:assert/strict'
import test from 'node:test'
import { contact, contactTargets } from '../src/drawing/contact'
import { example } from '../src/design'
import { isAngled, type Part } from '../src/model'

const cube: Part = {
  id:'A', name:'Block', kind:'board', material:'Pine', x:0, y:0, z:0,
  length:1, width:1, thickness:1, orientation:'xyz',
}
const next = {...cube,id:'B',x:4}

test('a 45° snap can touch only the bounding box, while square turns need no warning', () => {
  const angled: Part = {...cube, rotation:['z']}
  const target = {...next, y:1.125}
  const position = contact(angled,{x:2,y:0,z:0},contactTargets(angled,[angled,target]),'in')
  assert.ok(position)
  assert.equal(position.x + Math.SQRT2, target.x)
  // The rightmost tip is below the target, even though the boxes meet.
  assert.ok(position.y + Math.SQRT1_2 < target.y)
  assert.equal(isAngled(angled), true)
  assert.equal(isAngled(cube), false)
  assert.equal(isAngled({...cube,rotation:['z','z']}), false)
  assert.equal(isAngled({...cube,rotation:['x','z','-z','-x']}), false)
  assert.equal(isAngled({...cube,rotation:['x','z']}), true)
})

test('magnetic placement chooses nearest face without moving hidden or unchanged coordinates', () => {
  const targets = contactTargets(cube,[cube,next])
  assert.deepEqual(contact(cube,{x:2,y:0,z:0},targets,'in'),{x:3,y:0,z:0})
  assert.deepEqual(contact(cube,{x:30,y:0,z:0},targets,'in'),{x:5,y:0,z:0})
  assert.equal(contact(cube,{x:0,y:1,z:0},targets,'in'),null)
  assert.equal(contact(cube,{x:3,y:0,z:0},[],'in'),null)
})

test('an off-grid face still mates exactly while tangent axes land on the displayed grid', () => {
  const targets = contactTargets(cube,[cube,{...next,x:4.3}])
  assert.deepEqual(contact(cube,{x:2,y:.5,z:0},targets,'in'),{x:3.3,y:.5,z:0})
  assert.deepEqual(contact(cube,{x:200/25.4,y:2/25.4,z:0},targets,'mm'),{x:5.3,y:2/25.4,z:0})
})

test('movement far beyond a face preserves positive bearing area', () => {
  const targets = contactTargets(cube,[cube,next])
  const position = contact(cube,{x:9,y:90,z:0},targets,'in')
  assert.deepEqual(position,{x:4+15/16,y:1,z:0})
})

test('a hidden-axis gap cannot be bridged and edge-only contact is insufficient', () => {
  const behind = contactTargets(cube,[cube,{...next,z:2}])
  assert.equal(contact(cube,{x:3,y:2,z:0},behind,'in'),null)
  const diagonal = contactTargets(cube,[cube,{...next,z:1,y:1}])
  assert.equal(contact(cube,{x:3,y:0,z:0},diagonal,'in'),null)
})

test('reject descendants, even indirectly attached parts and contacts through other boards', () => {
  const anchor = {target:'A', from:0, to:0, offset:0} as const
  const linked = {...cube,id:'C',anchors:{x:anchor}}
  const child = {...cube,id:'D',anchors:{y:{...anchor,target:'C'}}}
  const targets = contactTargets(cube,[child,next,linked,cube])
  assert.deepEqual(targets.map(t=>t.part.id),['B'])
  const adjacent = {...cube,id:'E',x:3}
  const both = contactTargets(cube,[cube,next,adjacent])
  assert.deepEqual(contact(cube,{x:3,y:0,z:0},both,'in'),{x:2,y:0,z:0})
})

test('a shelf sliding along an already touching hidden face stays flush', () => {
  const [panel,shelf] = example().parts
  const targets = contactTargets(shelf,[panel,shelf])
  assert.deepEqual(contact(shelf,{x:3,y:4,z:shelf.z},targets,'in'),{x:3,y:4,z:shelf.z})
})
