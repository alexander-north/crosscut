import assert from 'node:assert/strict'
import test from 'node:test'
import { groupParts, paginate, printDimension } from '../src/paper/rows'
import type { Part } from '../src/model'

function part(id: string, values: Partial<Part> = {}): Part {
  return { id, name: 'Rail', material: 'Pine', kind: 'board',
    thickness: 1, length: 20, width: 4, orientation: 'xyz', x: 0, y: 0, z: 0, ...values }
}

test('printed cuts retain precise sizes when the selected grid rounds them', () => {
  assert.deepEqual(printDimension(4.5, 'mm'), { size: '4 1/2″', rounded: '≈114 mm' })
  assert.deepEqual(printDimension(114 / 25.4, 'in'), { size: '114 mm', rounded: '≈4 1/2″' })
  assert.deepEqual(printDimension(114 / 25.4, 'mm'), { size: '114 mm' })
  assert.deepEqual(printDimension(4.5, 'in'), { size: '4 1/2″' })
  assert.deepEqual(printDimension(0.01, 'mm'), { size: '0.01″', rounded: '<1 mm' })
  assert.deepEqual(printDimension(1.00001, 'in'), { size: '1.00001″', rounded: '≈1″' })
  const left = 2400 / 25.4 - 0.5
  assert.equal(printDimension(left, 'in').size, '93.98819″')
  assert.equal(printDimension(left, 'in', true).size, left + '″')
})

test('list excludes references, combines equal cuts and separates hardware', () => {
  const rows = groupParts([
    part('B1', {kind:'hardware', name:'Clamp'}), part('A1'),
    part('R1', {kind:'reference', name:'Desk'}),
    part('A2', {x:3, orientation:'xzy', name:'Stile'}),
    part('B2', {kind:'hardware', name:'Clamp'}), part('B3', {kind:'hardware', name:'Foot'}),
    part('A3', {material:'Oak'}), part('A4', {thickness:1.00001}),
    part('A5', {length:4, width:20}),
  ])
  assert.deepEqual(rows.map(row => row.ids), [['A1','A2'],['A3'],['A4'],['A5'],['B1','B2'],['B3']])
  assert.deepEqual(rows[0].names, ['Rail','Stile'])
})

test('page breaks account for repeated headings and wrapped rows', () => {
  const rows = groupParts([part('A1'), part('A2', {width:5}), part('B1', {kind:'hardware'})])
  assert.deepEqual(paginate(rows, [20,30,40], 60, 90, 10), [rows.slice(0,2), rows.slice(2)])
  assert.deepEqual(paginate(rows, [55,30,40], 60, 90, 10), [[], rows.slice(0,1), rows.slice(1)])
  assert.deepEqual(paginate([], [], 60, 90, 10), [[]])
})

test('a long run preserves every ID exactly once', () => {
  const parts = Array.from({length:150}, (_,i) => part('A' + i))
  const rows = groupParts(parts)
  assert.ok(rows.length > 1)
  assert.deepEqual(rows.flatMap(row => row.ids), parts.map(p => p.id))
})
