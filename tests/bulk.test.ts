import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accountSite } from '../src/accountSite'
import { duplicateParts, removeParts, setParts } from '../src/bulk'
import { example as create } from '../src/design'

const example = create()
const [first, second] = example.parts.filter((p) => p.kind === 'board')

test('bulk edits set material and thickness, but never resize hardware', () => {
  const clamp = example.parts.find((p) => p.kind === 'hardware')!
  const next = setParts(example, [first.id, clamp.id], { material: 'Oak', thickness: 0.5 })
  const get = (id: string) => next.parts.find((p) => p.id === id)!
  assert.deepEqual([get(first.id).material, get(first.id).thickness], ['Oak', 0.5])
  assert.deepEqual([get(clamp.id).material, get(clamp.id).thickness], ['Oak', clamp.thickness])
  assert.equal(get(second.id).material, second.material)
})

test('bulk duplicate keeps the originals and links copies to each other only', () => {
  const ids = [first.id, second.id]
  const { design, added } = duplicateParts(example, ids)
  assert.equal(added.length, 2)
  assert.deepEqual(design.parts.slice(0, example.parts.length), example.parts)
  for (const p of design.parts.filter((p) => added.includes(p.id)))
    for (const link of Object.values(p.anchors ?? {})) assert.ok(added.includes(link!.target))
})

test('bulk removal releases links to removed parts without moving the rest', () => {
  const next = removeParts(example, [first.id])
  assert.equal(next.parts.length, example.parts.length - 1)
  for (const p of next.parts) {
    const old = example.parts.find((o) => o.id === p.id)!
    assert.deepEqual([p.x, p.y, p.z], [old.x, old.y, old.z])
    for (const link of Object.values(p.anchors ?? {})) assert.notEqual(link!.target, first.id)
  }
})

test('only previews link to the account site, and only over https', () => {
  assert.equal(accountSite('x.workers.dev'), 'https://crosscut.northstarsoftware.com')
  assert.equal(accountSite('plans.example'), undefined)
  assert.equal(accountSite('x.workers.dev', ''), undefined)
  assert.equal(accountSite('x.workers.dev', 'javascript:alert(1)'), undefined)
  assert.equal(accountSite('x.workers.dev', 'https://plans.example/'), 'https://plans.example')
})
