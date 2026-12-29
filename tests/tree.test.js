import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Tree } from '../lib/tree.js'

const span = (id, parent, began, more = {}) => ({ id, parent, name: id, service: 'shop', began: String(began), took: 10, status: 'STATUS_CODE_OK', ...more })
const seen = (rows) => rows.map((row) => `${' '.repeat(row.depth)}${row.more ? `+${row.more}` : row.span.away ? `(${row.span.id})` : row.span.id}`)

test('every span stands below its parent, by the time it began, whatever the order they come in', () => {
  const rows = [span('c', 'b', 30), span('d', 'a', 15), span('b', 'a', 20), span('a', null, 10), span('e', 'b', 25)]
  const all = ['a', ' d', ' b', '  e', '  c']
  for (const given of [rows, rows.toReversed()]) assert.deepEqual(seen(new Tree().add(given).rows(new Set(['a', 'b']))), all)
})
test('times beyond what a number holds are told apart', () => {
  const rows = [span('later', 'a', '1767029262356832801'), span('first', 'a', '1767029262356832800'), span('a', '', '1767029262356832700')]
  assert.deepEqual(seen(new Tree().add(rows).rows(new Set(['a']))), ['a', ' first', ' later'])
})
test('a parent that has not come has a place that says so, until it comes', () => {
  const tree = new Tree().add([span('b', 'a', 20)])
  assert.deepEqual(seen(tree.rows(new Set(['a']))), ['(a)', ' b'])
  assert.deepEqual(seen(tree.add([span('a', null, 10)]).rows(new Set(['a']))), ['a', ' b'])
})
test('what is folded, and what is only counted, is not drawn', () => {
  const tree = new Tree().add([span('a', null, 10), span('b', 'a', 20)])
  tree.counts.set('a', 500)
  assert.deepEqual(seen(tree.rows(new Set())), ['a'])
  assert.deepEqual(seen(tree.rows(new Set(['a']))), ['a', ' b', ' +499'])
  assert.deepEqual(tree.way('b'), ['a'])
})
test('spans that are their own parents end', () => {
  const tree = new Tree().add([span('a', 'b', 10), span('b', 'a', 20)])
  assert.equal(tree.way('a').length, 2)
  assert.ok(tree.rows(new Set(['a', 'b'])).length < 10)
})
