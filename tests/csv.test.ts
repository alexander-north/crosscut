import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cell, cutListCsv, splitRow } from '../src/csv'
import { example } from '../src/design'
import { change, readRows } from '../src/parts'

test('cells quote delimiters and cannot start a formula', () => {
  assert.equal(cell('Rail'), 'Rail')
  assert.equal(cell('Oak, red'), '"Oak, red"')
  assert.equal(cell('6" shelf'), '"6"" shelf"')
  assert.equal(cell('a\nb'), '"a\nb"')
  for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '＝1']) assert.equal(cell(bad), "'" + bad)
  assert.equal(cell('\t=1'), `"'\t=1"`)
  assert.equal(cell(' =1'), "' =1")
  assert.equal(cell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`)
})
test('cut list groups equal parts, leaves out references and pastes back', () => {
  const start = example()
  let design = change(start, { ...start.parts[0], name: '=cmd|"x"', thickness: 23 / 32, material: 'Oak, red' })
  design = change(design, { ...design.parts[1], width: 18.5 / 25.4 })
  const text = cutListCsv(design)
  const [heading, ...rows] = text.slice(1).trimEnd().split('\r\n')
  assert.equal(heading, 'Name,Length,Width,Thickness,Material,Quantity,Type,Part IDs')
  assert.equal(rows.length, 4)
  assert.equal(rows[0], `"'=cmd|""x""",63 in,10 in,23/32 in,"Oak, red",1,Board,A01`)
  assert.match(rows[1], /18\.5 mm/)
  assert.equal(rows[3], 'C-clamp,3/4 in,4 in,3 in,Steel,3,C-clamp,B01 B02 B03')
  assert.doesNotMatch(text, /Desktop/)
  const back = readRows(rows.slice(0, 2).map((r) => r.split(',').slice(0, -2).join(',')).join('\n'), { title: '', unit: 'in', parts: [] })
  assert.deepEqual(back.parts.map((p) => p.thickness), [23 / 32, 1])
})
test('a long run stays one row', () => {
  const [panel] = example().parts
  const parts = Array.from({ length: 200 }, (_, i) => ({ ...panel, id: 'P' + i }))
  assert.equal(cutListCsv({ title: '', unit: 'mm', parts }).trimEnd().split('\r\n').length, 2)
})
test('pasted rows split on tabs or unquoted commas', () => {
  assert.deepEqual(splitRow('A, 4\' 6", , "x ""y"", z",2'), ['A', '4\' 6"', '', 'x "y", z', '2'])
  assert.deepEqual(splitRow('A\t1,5\t'), ['A', '1,5', ''])
})
