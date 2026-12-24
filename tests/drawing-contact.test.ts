import assert from 'node:assert/strict'
import test from 'node:test'
import { contact, contactTargets } from '../src/drawing/contact'
import { dragged } from '../src/drawing/geometry'
import { example } from '../src/design'
import { isAngled, type Part } from '../src/model'

const cube: Part = {
  id:'A', name:'Block', kind:'board', material:'Pine', x:0, y:0, z:0,
  length:1, width:1, thickness:1, orientation:'xyz',
}
const next = {...cube,id:'B',x:4}

test('Side drag seats an existing upright on top from either touching side', () => {
  const base:Part = {...cube,id:'Base',orientation:'zyx',length:8,width:1.875,thickness:.75}
  const post:Part = {...cube,orientation:'zyx',length:.5625,width:5.9375,thickness:1/16,x:.75,y:1.8125,z:1}
  const desired = {x:post.x,y:post.y,z:2}
  const targets = contactTargets(post,[base])
  const seated = {x:11/16,y:base.width,z:2}
  assert.deepEqual(contact(post,desired,targets,'in',8/68,'Side'),seated)
  assert.deepEqual(contact(post,{...desired,y:2},targets,'in',8/68,'Side'),seated)
  assert.deepEqual(contact({...post,x:-1/16},{...desired,x:-1/16},targets,'in',8/68,'Side'),{...seated,x:0})
  assert.deepEqual(contact(post,desired,targets,'in',8/68),desired)
  assert.deepEqual(contact(post,{...desired,y:1},targets,'in',8/68,'Side'),{...desired,y:1})
  const obstruction = {...post,id:'C',...seated}
  assert.deepEqual(contact(post,desired,contactTargets(post,[base,obstruction]),'in',8/68,'Side'),desired)
  assert.equal(contact({...post,x:1},{...desired,x:1},targets,'in',8/68,'Side'),null)
})

test('orthographic drags seat on both ends of each visible axis from either depth face', () => {
  const base = {...cube,id:'Base',length:4,width:4,thickness:4}
  const planes = {Front:'z',Back:'z',Top:'y',Underside:'y',Side:'x'} as const
  for (const view of Object.keys(planes) as (keyof typeof planes)[]) {
    const hidden = planes[view]
    for (const axis of ['x','y','z'] as const) {
      if (axis === hidden) continue
      for (const depth of [-1,4]) for (const face of [-1,4]) {
        const part = {...cube,x:1.5,y:1.5,z:1.5,[hidden]:depth}
        const desired = {x:part.x,y:part.y,z:part.z,[axis]:face+(face<0?1:-1)/16}
        const targets = contactTargets(part,[base])
        const expected = {...desired,[axis]:face,[hidden]:depth<0?0:3}
        assert.deepEqual(contact(part,desired,targets,'in',.1,view),expected,view+' '+axis+' '+face)
        assert.deepEqual(contact(part,desired,targets,'in',.1,'Three-quarter'),desired)
      }
    }
  }
})

test('near two edges choose the closest clear face and keep its exact metric position', () => {
  const base = {...cube,id:'Base',length:4.013,width:4.018,thickness:2}
  const part = {...cube,x:1,y:1,z:2}
  const desired = {x:4,y:4,z:2}
  const targets = contactTargets(part,[base])
  assert.deepEqual(contact(part,desired,targets,'mm',.1,'Back'),{x:4.013,y:4,z:1})
})

test('slight overshoot in Top still mates thin board ends instead of catching a side sliver', () => {
  const board:Part = {...cube,orientation:'zyx',length:12,width:3,thickness:.25,y:1/3}
  const target = {...board,id:'B',z:16}
  const targets = contactTargets(board,[board,target])
  const desired = dragged(board,'Top','in',1/16,4.375)
  const radius = 8/12 // eight pixels at 12 px per inch
  assert.deepEqual(contact(board,desired,targets,'in',radius),{x:0,y:board.y,z:4})
  // The same overshoot is deliberate at high zoom. Exact side placements also win.
  const side = {x:.25,y:board.y,z:4.375}
  assert.deepEqual(contact(board,desired,targets,'in',8/48),side)
  assert.deepEqual(contact(board,side,targets,'in',radius),side)
})

test('Top respects a competing rail and a one-tick hidden thickness', () => {
  const board:Part = {...cube,orientation:'xzy',length:8,thickness:1/16}
  const end = {...board,id:'B',x:10}
  const rail = {...board,id:'C',z:1}
  const targets = contactTargets(board,[board,end,rail])
  const desired = dragged(board,'Top','in',1.875,1/16)
  assert.deepEqual(contact(board,desired,targets,'in',.25),{x:1.875,y:0,z:0})
  assert.deepEqual(contact(board,{...desired,x:2},targets,'in',.25),{x:2,y:0,z:0})
  const above = contactTargets(board,[board,{...end,y:2/16}])
  assert.equal(contact(board,desired,above,'in',.25),null)
})

test('a one-tick side drift can be a subpixel in Top, but a deliberate side contact at high zoom', () => {
  const part:Part = {...cube,orientation:'zyx',length:12,width:3,thickness:1/16}
  const targets = contactTargets(part,[part,{...part,id:'B',z:16}])
  const desired = dragged(part,'Top','in',1/16,4.375)
  const flush = {x:0,y:0,z:4}
  assert.deepEqual(contact(part,desired,targets,'in',8/10),flush)
  assert.deepEqual(contact(part,desired,targets,'in',8/80),desired)
  assert.deepEqual(contact(part,dragged(part,'Side','in',-4.375,1/16),targets,'in',8/16.5),flush)
})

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
