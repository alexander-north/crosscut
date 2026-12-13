import assert from 'node:assert/strict'
import test from 'node:test'
import { baseSize, hardwareTypes, partFrame, size, views, type Part, type RotationStep } from '../src/model'
import { anchors, axes, boxes, bounds, camera } from '../src/drawing/geometry'
import { hardwareGeometry } from '../src/hardware/geometry'
import { hardwarePreset } from '../src/hardware/presets'
import { groupParts } from '../src/paper/rows'

const part: Part = {
  id:'A01', name:'Rail', material:'Oak', kind:'board',
  length:10, width:4, thickness:1, orientation:'xyz', x:-5, y:3, z:-4,
}
const near = (a: number, b: number) => assert.ok(Math.abs(a-b) < 1e-9, a+' ≠ '+b)

test('right-handed turns are ordered about world axes after the orientation permutation', () => {
  const xThenY = partFrame({...part, rotation:['x','x','y','y']})
  assert.deepEqual(xThenY.basis, {x:{x:0,y:0,z:-1}, y:{x:1,y:0,z:0}, z:{x:0,y:-1,z:0}})
  assert.deepEqual(xThenY.size, {x:4,y:1,z:10})
  assert.deepEqual(size({...part, rotation:['y','y','x','x']}), {x:1,y:10,z:4})
  assert.deepEqual(size({...part, orientation:'zyx', rotation:['-x','-x']}), {x:1,y:10,z:4})
  const turn = partFrame({...part, rotation:['z']})
  near(turn.basis.x.x, Math.SQRT1_2)
  near(turn.basis.x.y, Math.SQRT1_2)
  near(turn.basis.y.x, -Math.SQRT1_2)
  near(turn.size.x, 14*Math.SQRT1_2)
  near(turn.size.y, 14*Math.SQRT1_2)
  assert.equal(turn.size.z, 1)
})

test('full turns and ordered inverses restore the original box without sliver faces', () => {
  const turns: RotationStep[] = ['-y','z','x','y','-z','-z']
  const reverse = turns.slice().reverse().map(t => (t.startsWith('-') ? t[1] : '-'+t) as RotationStep)
  for (const rotation of [Array<RotationStep>(8).fill('x'), [...turns,...reverse]]) {
    const restored = {...part, rotation}
    assert.deepEqual(size(restored),baseSize(part))
    for (const view of views) {
      const [a,b] = [part,restored].map(p => boxes([p],view)[0])
      assert.deepEqual(a.faces,b.faces)
      assert.deepEqual(a.corners,b.corners)
    }
  }
})

test('the actual corners define the world envelope and every projected face', () => {
  const p:Part = {...part, orientation:'zxy', rotation:['y','x','-z']}
  const s = size(p)
  for (const view of views) {
    const [obj] = boxes([p],view)
    const {project, eye} = camera(view)
    const projected = obj.corners.map(project)
    for (const edge of ['left','right','top','bottom'] as const)
      near(obj[edge],bounds(projected)[edge])
    for (const a of axes) {
      near(Math.min(...obj.corners.map(v=>v[a])),p[a])
      near(Math.max(...obj.corners.map(v=>v[a])),p[a]+s[a])
      near(obj.center[a],p[a]+s[a]/2)
      assert.equal(obj.faces.some(f=>f.axis===a), Math.abs(eye.dot(obj.basis[a])) > 1e-12)
    }
    for (const face of obj.faces) for (const point of face.points)
      assert.ok(projected.some(c=>c.x===point.x && c.y===point.y))
  }
  assert.deepEqual(groupParts([part,{...p,id:'A02'}])[0].ids,['A01','A02'])
})

test('touching angled surfaces paint back to front even when world envelopes overlap', () => {
  const rear:Part = {...part,rotation:['y']}
  const front = {...rear,id:'A02',x:rear.x+Math.SQRT1_2,z:rear.z+Math.SQRT1_2}
  for (const pair of [[rear,front],[front,rear]]) {
    assert.deepEqual(boxes(pair,'Front').map(b=>b.part.id), ['A01','A02'])
    assert.deepEqual(boxes(pair,'Back').map(b=>b.part.id), ['A02','A01'])
  }
})

test('print leaders avoid channel openings and keep parts visible through them', () => {
  const bracket = { ...hardwarePreset(part,'c-bracket'), x:0, y:0, z:0, id:'B' }
  const block = { ...part, x:-1, y:1, z:1, length:1, width:1, thickness:0.5 }
  const leaders = anchors(boxes([bracket,block],'Side'))
  assert.equal(leaders.length,2)
  const endpoint = leaders.find(l => l.id === 'B')!.point
  // A right elevation has -z horizontal and -y vertical.
  assert.ok(-endpoint.x <= bracket.gauge! || -endpoint.y <= bracket.gauge! ||
    -endpoint.y >= bracket.length-bracket.gauge!)
})

test('all hardware is transformed inside its oriented box, with driver visible only at the head', () => {
  for (const type of hardwareTypes) {
    const p:Part = {...hardwarePreset(part,type),rotation:['x','-y','z']}
    for (const view of views) {
      const [box] = boxes([p],view)
      const actual = bounds(hardwareGeometry(p,view,80).flatMap(s=>s.points))
      assert.ok(actual.left < actual.right && actual.bottom > actual.top)
      for (const edge of ['left','right','top','bottom'] as const) {
        const sign = edge === 'left' || edge === 'top' ? -1 : 1
        assert.ok((actual[edge]-box[edge])*sign < 1e-9,type+' '+view+' '+edge)
        if (type === 'strap') near(actual[edge],box[edge])
      }
    }
  }
  const screw:Part = {...hardwarePreset(part,'screw'),rotation:['x','x']}
  assert.ok(hardwareGeometry(screw,'Front').some(s=>s.shade===2))
  assert.ok(!hardwareGeometry(screw,'Back').some(s=>s.shade===2))
})
