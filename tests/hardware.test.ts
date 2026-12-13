import test from 'node:test'
import assert from 'node:assert/strict'
import { hardwareTypes, views, size, type Part } from '../src/model'
import { boxes, bounds } from '../src/drawing/geometry'
import { hardwareGeometry } from '../src/hardware/geometry'
import { hardwareFields, hardwarePreset, hardwareType, normalizeHardware, validateHardware } from '../src/hardware/presets'
import { groupParts } from '../src/paper/rows'

const original: Part = {
  id:'B01', name:'Clamp', kind:'hardware', material:'Steel',
  length:1, width:0.4, thickness:3, orientation:'xyz', x:-2, y:3, z:4,
}
const orientations = ['xyz','xzy','yzx','yxz','zxy','zyx'] as const

test('legacy clamps preserve dimensions and positions without rewriting the design', () => {
  assert.equal(hardwareType(original), 'c-clamp')
  assert.deepEqual(normalizeHardware(original), original)
  assert.equal(hardwareFields(original)[3].label, 'Frame')
  assert.equal(hardwareFields(original).length, 4)
  assert.deepEqual(size(original), {x:1, y:0.4, z:3})
  assert.ok(hardwareGeometry(original,'Side').length > 1)
})

test('all six hardware profiles fit their measured bounds in all orientations and fixed views', () => {
  for (const type of hardwareTypes) {
    const preset = hardwarePreset(original, type)
    assert.ok(validateHardware(preset))
    for (const orientation of orientations) {
      const p = { ...preset, orientation, length:preset.length*1.375 }
      for (const view of views) {
        const [box] = boxes([p],view)
        const surfaces = hardwareGeometry(p,view,85)
        const points = surfaces.flatMap(s => s.points)
        assert.ok(points.length > 2)
        const actual = bounds(points)
        const id = type+' '+orientation+' '+view
        for (const edge of ['left','right','top','bottom'] as const) {
          assert.ok(Number.isFinite(actual[edge]), id)
          if (view === 'Three-quarter') {
            const sign = edge === 'left' || edge === 'top' ? -1 : 1
            assert.ok((actual[edge]-box[edge])*sign < 1e-8, id)
          } else {
            assert.ok(Math.abs(actual[edge]-box[edge]) < 1e-8, id+' '+edge)
          }
        }
      }
    }
  }
})

test('round head edits affect both transverse axes and reject larger shafts', () => {
  for (const type of ['screw','nail'] as const) {
    const p = hardwarePreset(original,type)
    const updated = normalizeHardware({...p,width:0.75})
    assert.equal(updated.thickness,0.75)
    assert.equal(updated.gauge,p.gauge)
    assert.equal(updated.id,p.id)
    assert.equal(updated.name,p.name)
    assert.equal(updated.x,p.x)
    assert.ok(!validateHardware({...p,width:0.75}))
    assert.throws(() => normalizeHardware({...p,gauge:2}), /shaft/)
  }
})

test('angle and channel walls must leave an opening and change the profile when edited', () => {
  for (const type of ['l-bracket','c-bracket','c-clamp'] as const) {
    const p = hardwarePreset(original,type)
    assert.throws(() => normalizeHardware({...p,gauge:0}))
    assert.throws(() => normalizeHardware({...p,gauge:p.width}))
    assert.notDeepEqual(hardwareGeometry(p,'Side'), hardwareGeometry({...p,gauge:0.25},'Side'))
    const board = normalizeHardware({...p,kind:'board'})
    assert.equal('gauge' in board,false)
    assert.equal('hardware' in board,false)
  }
})

test('print groups equal hardware independent of orientation, and distinguishes gauges and profiles', () => {
  const p = hardwarePreset(original,'l-bracket')
  const rows = groupParts([p, {...p,id:'B02',orientation:'xyz'}, {...p,id:'B03',gauge:0.25},
    {...p,id:'B04',hardware:'c-bracket'}])
  assert.deepEqual(rows.map(row => row.ids), [['B01','B02'],['B03'],['B04']])
})
