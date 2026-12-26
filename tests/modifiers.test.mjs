// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'

// Compiled here, so the test does not depend on Node's own TypeScript support.
const src = readFileSync(new URL('../src/lib/modifiers.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(src, { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText
const { defaultPicks, minPicks, missingGroups, togglePick } =
  await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

const group = (over = {}, ids = ['a', 'b', 'c'], defaults = []) => ({
  id: 'g', is_required: false, min_select: 0, max_select: 5,
  modifiers: ids.map(id => ({ id, is_default: defaults.includes(id) })), ...over,
})
const size = group({ is_required: true, min_select: 1, max_select: 1 })

test('a required group blocks until one option is picked', () => {
  assert.deepEqual(missingGroups([size], {}).map(g => g.id), ['g'])
  assert.deepEqual(missingGroups([size], { b: true }), [])
})

test('required with min_select 0 still needs one; required with 2 needs two', () => {
  assert.equal(minPicks(group({ is_required: true })), 1)
  const two = group({ is_required: true, min_select: 2 })
  assert.equal(missingGroups([two], { a: true }).length, 1)
  assert.equal(missingGroups([two], { a: true, b: true }).length, 0)
})

test('an optional group never blocks, whatever min_select says', () => {
  assert.equal(missingGroups([group({ min_select: 1 })], {}).length, 0)
})

test('a badly set group does not block the sale', () => {
  assert.equal(minPicks(group({ is_required: true, min_select: 1 }, [])), 0)
  assert.equal(minPicks(group({ is_required: true, min_select: 4, max_select: 2 })), 2)
  assert.equal(minPicks(group({ is_required: true, min_select: 4, max_select: 9 })), 3)
})

test('single choice swaps; picking again clears it', () => {
  assert.deepEqual(togglePick(size, { a: true, other: true }, 'b'), { b: true, other: true })
  assert.deepEqual(togglePick(group({ max_select: 1 }), { a: true }, 'a'), {})
})

test('no more than max_select options', () => {
  const g = group({ max_select: 2 })
  const two = togglePick(g, togglePick(g, {}, 'a'), 'b')
  assert.deepEqual(togglePick(g, two, 'c'), two)
  assert.deepEqual(togglePick(g, two, 'a'), { b: true })
})

test('defaults are kept, up to max_select', () => {
  assert.deepEqual(defaultPicks([group({ max_select: 1 }, ['a', 'b'], ['a', 'b'])]), { a: true })
  assert.deepEqual(defaultPicks([group({}, ['a', 'b'], ['b'])]), { b: true })
})
