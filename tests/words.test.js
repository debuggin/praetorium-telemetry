import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hours, parts, roof } from '../lib/chart.js'
import { servicesOf } from '../lib/services.js'
import { aheadOf, between, timeOf } from '../lib/store.js'
import { lasts, measured, took } from '../lib/words.js'

test('values in the units of OpenTelemetry', () => {
  assert.equal(measured(1536, 'By'), '1.5 KB')
  assert.equal(measured(0.348, '1', 'system.cpu.utilization'), '34.8%')
  assert.equal(measured(2_400_000, '{tile}/s'), '2.4 M tile/s')
  assert.equal(measured(0.25, 's'), '250 ms')
  assert.equal(measured(null, 'By'), '–')
})
test('how long something took', () => {
  assert.equal(took(850), '850 ns')
  assert.equal(took(1_500_000n), '1.5 ms')
  assert.equal(took(3_826_067_814_400n), '1 h 4 min')
  assert.equal(lasts(125_000), '2 min 5 s')
})
test('the time that an address speaks of', () => {
  assert.deepEqual([timeOf({}).span, timeOf({ last: '6h' }).span, timeOf({ last: 'nonsense' }).word], [3600, 21_600, '1h'])
  assert.deepEqual(timeOf({ from: '1000', to: '61000' }), { live: false, span: 60, from: 1000, to: 61_000, word: '', says: '' })
  assert.equal(timeOf({ from: '5', to: '1' }).live, true)
  assert.equal(between(0, 60_000, 0).includes('–'), true)
})
test('however long a question waited or its answer lay, a clock that is right is not put wrong', () => {
  const [HOUR, MIN] = [3_600_000, 60_000]
  // Asked at 0, answered by the store at `at`, and read here at the third time.
  const ahead = (at, read, other = 0) => aheadOf(at + other, 0, read)
  assert.equal(ahead(10, 20), 0)
  assert.equal(ahead(2 * HOUR, 2 * HOUR + 20), 0, 'a question that waited two hours')
  assert.equal(ahead(10, 2 * HOUR), 0, 'an answer that lay for two hours')
  // One that is wrong is put right as far as the answer shows, and never beyond that.
  assert.equal(ahead(10, 20, 5 * MIN), 5 * MIN - 10)
  assert.equal(ahead(10, 20, -5 * MIN), -5 * MIN + 10)
  assert.equal(ahead(2 * HOUR, 2 * HOUR + 20, 5 * MIN), 5 * MIN - 20)
  assert.equal(ahead(2 * HOUR, 2 * HOUR + 20, -5 * MIN), 0)
})
test('a scale ends at a round number, and a line has a gap where nothing was told', () => {
  assert.deepEqual([roof(0), roof(0.87), roof(23), roof(3e9, 1024)], [1, 1, 30, 4 * 1024 ** 3])
  assert.equal(parts([[0, 1], [10, 1], [20, 1], [900, 1]], 0.01).length, 2)
  assert.ok(hours(0, 3_600_000, 6).length <= 7)
})
test('a service is what its spans, logs and metrics say together', () => {
  const [one] = servicesOf([{ service: 'shop', at: 0, n: 5, errors: 1, last: 10 }], [{ service: 'shop', at: 0, n: 3, errors: 2, last: 20 }], [{ service: 'shop', id: 1, last: 30 }])
  assert.deepEqual(one, { name: 'shop', last: 30, spans: 5, failed: 1, logs: 3, errors: 2, steps: [{ at: 0, n: 8, errors: 3 }] })
})
