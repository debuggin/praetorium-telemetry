import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bar, bars, moment, offset, ticks } from '../lib/scale.js'
import { shares, Spans, waits } from '../lib/spans.js'

const row = (id, parent, began, took = 10, more = {}) => ({ id, parent, name: id, service: 'shop', began: String(began), took, status: 'STATUS_CODE_OK', ...more })
const of = (rows, began = 0) => new Spans(began).add(rows)
const every = { open: () => true }
const seen = (rows) => rows.map((row) => `${' '.repeat(row.depth)}${row.waits ? '…' : row.rest ? `${row.rest.spans.length} of ${row.rest.n}` : row.group ? `${row.group.n} × ${row.group.name}` : row.span.away ? `(${row.key})` : row.key}`)

test('every span stands below its parent, by the time it began, whatever the order they come in', () => {
  const rows = [row('c', 'b', 30), row('d', 'a', 15), row('b', 'a', 20), row('a', null, 10), row('e', 'b', 25)]
  for (const given of [rows, rows.toReversed()]) assert.deepEqual(seen(of(given).rows(every)), ['a', ' d', ' b', '  e', '  c'])
})
test('times beyond what a number holds are told apart', () => {
  const rows = [row('later', 'a', '1767029262356832801'), row('first', 'a', '1767029262356832800'), row('a', '', '1767029262356832700')]
  assert.deepEqual(seen(of(rows, '1767029262356832700').rows(every)), ['a', ' first', ' later'])
})
test('a parent that has not come has a place that says so, until it comes', () => {
  const spans = of([row('b', 'a', 20)])
  assert.deepEqual(seen(spans.rows(every)), ['(a)', ' b'])
  assert.deepEqual(seen(spans.add([row('a', null, 10)]).rows(every)), ['a', ' b'])
})
test('spans that are their own parents end', () => {
  const spans = of([row('a', 'b', 10), row('b', 'a', 20)])
  assert.equal(spans.way('a').length, 2)
  assert.ok(spans.rows(every).length < 10)
})
test('what is folded is not there, and what is counted and not here yet waits', () => {
  const spans = of([row('a', null, 10, 90, { n: 500 }), row('b', 'a', 20)])
  assert.deepEqual(seen(spans.rows({ open: () => false })), ['a'])
  assert.deepEqual(seen(spans.rows(every)), ['a', ' …'])
  spans.loaded.add('a')
  assert.deepEqual(seen(spans.rows(every)), ['a', ' b'])
})
test('three equal spans under one are one row with their number, total and slowest, two are two', () => {
  const equal = (n) => Array.from({ length: n }, (_, k) => row(`e${k}`, 'a', 20 + k * 10, 5 + k, { name: 'read', status: k === 1 ? 'STATUS_CODE_ERROR' : '' }))
  assert.deepEqual(seen(of([row('a', null, 0, 100), ...equal(2)]).rows(every)), ['a', ' e0', ' e1'])
  const spans = of([row('a', null, 0, 100), ...equal(3), row('other', 'a', 25)])
  const folded = spans.rows({ open: (key) => key === 'a' })
  assert.deepEqual(seen(folded), ['a', ' 3 × read', ' other'])
  const { n, total, most, failed, at, end } = folded[1].group
  assert.deepEqual({ n, total, most, failed, at, end }, { n: 3, total: 18, most: 7, failed: 1, at: 20, end: 47 })
  assert.deepEqual(seen(spans.rows(every)), ['a', ' 3 × read', '  e0', '  e1', '  e2', ' other'])
  // The same name of another service is something else.
  assert.equal(seen(of([row('a', null, 0, 100), ...equal(2), row('x', 'a', 50, 5, { name: 'read', service: 'bank' })]).rows(every)).length, 4)
  assert.ok(spans.opens('e1').every((key) => spans.rows(every).some((row) => row.key === key && row.opened)))
})
test('of a level that is too large the store has the numbers, and what is here is said to be a part', () => {
  const spans = of([row('a', null, 0, 1000, { n: 9000 }), ...Array.from({ length: 4 }, (_, k) => row(`e${k}`, 'a', k, 5, { name: 'read' }))])
  spans.loaded.add('a')
  spans.told.set('a', new Map([['["read","shop"]', { n: 8999, total: 5e4, most: 5, failed: 2, at: 0, end: 900 }], ['["rare","shop"]', { n: 1, total: 1, most: 1, failed: 0, at: 5, end: 6 }]]))
  assert.deepEqual(seen(spans.rows(every)), ['a', ' 8999 × read', '  e0', '  e1', '  e2', '  e3', '  4 of 8999', ' 1 × rare', '  0 of 1'])
})
test('a part of the time has only what ran in it, and a list of found spans what they lie in', () => {
  const spans = of([row('a', null, 0, 100), row('b', 'a', 10, 10), row('c', 'a', 50, 10), row('d', 'c', 52, 2), row('e', 'a', 80, 10)])
  assert.deepEqual(seen(spans.rows({ ...every, from: 51, to: 60 })), ['a', ' c', '  d'])
  assert.deepEqual(seen(spans.rows({ ...every, only: new Set(['a', 'c', 'd']) })), ['a', ' c', '  d'])
})
test('each moment of a span is its own or belongs to one below it, and together they are all of it', () => {
  const span = { at: 0, took: 100 }
  const one = (id, at, took, name = id) => ({ id, at, took, name, service: 'shop' })
  const parts = (below) => waits(span, below).map(({ span, from, to }) => `${span?.id ?? '-'} ${from}-${to}`)
  assert.deepEqual(parts([]), ['- 0-100'])
  assert.deepEqual(parts([one('a', 10, 20), one('b', 40, 50)]), ['- 90-100', 'b 40-90', '- 30-40', 'a 10-30', '- 0-10'])
  // Of two that ran at once it waited for the one that ended last; what outlasts it and began before it is cut.
  assert.deepEqual(parts([one('a', 10, 60), one('b', 40, 60), one('c', 0, 5)]), ['b 40-100', 'a 10-40', '- 5-10', 'c 0-5'])
  assert.deepEqual(parts([one('early', -50, 100), one('late', 90, 500)]), ['late 90-100', '- 50-90', 'early 0-50'])
  assert.deepEqual(parts([one('none', 50, 0)]), ['- 0-100'])
  let seed = 7
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  for (let k = 0; k < 200; k++) {
    const below = Array.from({ length: 1 + Math.floor(random() * 30) }, (_, n) => one(`s${n}`, Math.floor(random() * 140) - 20, Math.floor(random() * 40), `kind ${n % 4}`))
    const all = waits(span, below)
    assert.equal(all[0].to, 100)
    assert.equal(all.at(-1).from, 0)
    all.forEach((part, n) => assert.ok(part.from < part.to && (!n || all[n - 1].from === part.to)))
    const idle = Array.from({ length: 100 }, (_, t) => t).filter((t) => !below.some((one) => one.at <= t && one.at + one.took >= t + 1)).length
    assert.equal(all.filter((part) => !part.span).reduce((sum, part) => sum + part.to - part.from, 0), idle)
    assert.equal(shares(span, below).reduce((sum, share) => sum + share.time, 0), 100)
  }
})
test('where the time went is told by kind, the most first, with the one that took the most of it', () => {
  const one = (id, at, took, name) => ({ id, at, took, name, service: 'shop' })
  const [most, own, last] = shares({ at: 0, took: 100 }, [one('a', 0, 10, 'read'), one('b', 10, 40, 'read'), one('c', 60, 15, 'write')])
  assert.deepEqual([most.name, most.n, most.time, most.most.id, most.mostTime], ['read', 2, 50, 'b', 40])
  assert.deepEqual([own.own, own.time], [true, 35])
  assert.deepEqual([last.name, last.time], ['write', 15])
})
test('bars stand on one scale, are always seen and never over the edge', () => {
  assert.deepEqual(bar({ at: 25, took: 50 }, 0, 100, 400), { left: 100, width: 200 })
  assert.deepEqual(bar({ at: 100, took: 0 }, 0, 100, 400), { left: 398, width: 2 })
  assert.deepEqual(bar({ at: 0, took: 100 }, 25, 75, 400), { left: 0, width: 400 })
  assert.equal(bar({ at: 0, took: 10 }, 25, 75, 400), null)
  assert.deepEqual(bars([{ at: 0, took: 10 }, { at: 10, took: 10 }, { at: 50, took: 10 }], 0, 100, 100), [{ left: 0, width: 20 }, { left: 50, width: 10 }])
})
test('the ticks of a scale are round, inside of it, and no more than have room', () => {
  const S = 1e9
  assert.deepEqual(ticks(0, 1000e6, 5).map((one) => one.says), ['0.0 s', '0.2 s', '0.4 s', '0.6 s', '0.8 s', '1.0 s'])
  assert.deepEqual(ticks(0, 64 * 60 * S, 6).map((one) => one.says), ['0:00', '15:00', '30:00', '45:00', '1:00:00'])
  assert.deepEqual(ticks(0, 36e6, 5).map((one) => one.says), ['0 ms', '10 ms', '20 ms', '30 ms'])
  for (const [from, to] of [[0, 1], [0, 37], [1234, 5678], [7e9, 7.0001e9], [0, 3e14], [61e9, 61.5e9]]) {
    const all = ticks(from, to, 8)
    assert.ok(all.length >= 1 && all.length <= 10, `${from} to ${to}: ${all.length}`)
    assert.ok(all.every(({ at }) => at >= from && at <= to))
    assert.equal(new Set(all.map(({ says }) => says)).size, all.length)
  }
})
test('a time from the beginning of the trace is as exact as it needs to be', () => {
  assert.deepEqual([offset(90 * 1e9, 1e9), offset(3_661 * 1e9, 1e9), offset(-5e6, 1e6), offset(1_234, 1)], ['1:30', '1:01:01', '-5 ms', '1.234 µs'])
  assert.deepEqual([moment(661_123_400_000, 3.8e12), moment(8_123_400_000, 3.8e12), moment(630e6, 1e9)], ['11:01.123', '0:08.123', '0.630 s'])
})
