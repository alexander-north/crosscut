import assert from 'node:assert/strict'
import { test } from 'node:test'
import { example } from '../src/design'
import { record, type Step } from '../src/history'
import type { Design } from '../src/model'
import { translate } from '../src/selection'

function run(moves: { x: number; key?: string; wait?: number }[], start = example()) {
  let design = start
  let history: Design[] = []
  let step: Step = null
  let at = 1000
  for (const { x, key, wait = 40 } of moves) {
    at += wait
    const next = translate(design, ['A01'], { x })
    ;({ history, step } = record(history, design, next, step, key, at))
    design = next
  }
  return { history, design }
}
const nudge = { x: 1 / 16, key: 'A01 x' }

test('holding an arrow key is one undo step', () => {
  const edit = { x: 3 }
  const { history } = run([edit, ...Array(200).fill(nudge)])
  assert.equal(history.length, 2)
  assert.deepEqual(history[0], example())
  assert.deepEqual(history[1], translate(example(), ['A01'], { x: 3 }))
})
test('a pause, another axis or another edit starts a new step', () => {
  assert.equal(run([nudge, { ...nudge, wait: 601 }]).history.length, 2)
  assert.equal(run([nudge, { ...nudge, key: 'A01 y' }]).history.length, 2)
  assert.equal(run([nudge, { x: 1 }, nudge]).history.length, 3)
})
test('nudging back to the start leaves nothing to undo', () => {
  assert.equal(run([nudge, { ...nudge, x: -1 / 16 }]).history.length, 0)
})
test('ordinary edits keep the most recent 80 steps', () => {
  assert.equal(run(Array(95).fill({ x: 1 })).history.length, 80)
})
