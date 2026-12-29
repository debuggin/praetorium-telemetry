import assert from 'node:assert/strict'
import { test } from 'node:test'
import { find, groupsOf, linesOf, metricsOf, physicalOf, quantile, runOf, stepFor } from '../lib/metrics.js'

const options = (type, more = '') => `greptime.semantic.metric.original_name=shop.${type} greptime.semantic.metric.type=${type} ${more}on_physical_table=under`
const row = (at, value, more = {}) => ({ at, first: at, last: at, service: 'shop', label: 'shop', instance: 'shop', mean: value, most: value, total: value, ...more })

test('the tables of a histogram are one metric, and what is no metric is none', () => {
  const tables = ['h_bucket', 'h_sum', 'h_count', 'jobs_total', 'temperature', 'opentelemetry_logs', 'under'].map((table_name, table_id) => ({ table_name, table_id, create_options: table_name === 'under' ? 'physical_metric_table=true' : table_name === 'temperature' ? options('gauge', 'greptime.semantic.metric.unit=Cel ') : '' }))
  const columns = tables.flatMap(({ table_name }) => (table_name === 'opentelemetry_logs' ? ['service_name'] : ['greptime_value', 'service_name', 'le', 'room']).map((column_name) => ({ table_name, column_name })))
  const all = metricsOf(tables, columns)
  assert.deepEqual(all.map(({ name, table, kind, unit, labels }) => [name, table, kind, unit, labels.join()]), [
    ['h', 'h_bucket', 'histogram', '', 'room'], ['jobs_total', 'jobs_total', 'counter', '', 'room'], ['shop.gauge', 'temperature', 'gauge', 'Cel', 'room']])
  assert.equal(find(all, 'shop.gauge').table, 'temperature')
  assert.equal(physicalOf(tables), 'under')
})
test('a gauge is its mean in each step', () => {
  assert.deepEqual(linesOf({ kind: 'gauge' }, [row(20, 4), row(10, 2)], 1), [{ name: 'shop', points: [[10, 2], [20, 4]] }])
})
test('a counter is what was added in a second, also after it began anew', () => {
  const rows = [row(0, 100), row(10_000, 150), row(20_000, 30), row(30_000, 40)]
  assert.deepEqual(linesOf({ kind: 'counter' }, rows, 10), [{ name: 'shop', points: [[10_000, 5], [20_000, 3], [30_000, 1]] }])
})
test('a step that is not over yet does not look like a fall', () => {
  const rows = [row(0, 100, { last: 9000 }), row(10_000, 150, { last: 19_000 }), row(20_000, 180, { last: 25_000 })]
  assert.deepEqual(linesOf({ kind: 'counter' }, rows, 10)[0].points, [[10_000, 5], [20_000, 5]])
  assert.deepEqual(linesOf({ kind: 'counter' }, [...rows.slice(0, 2), row(20_000, 150, { last: 20_000 })], 10)[0].points, [[10_000, 5]])
})
test('a counter that is told as differences is its sum in a step', () => {
  assert.deepEqual(linesOf({ kind: 'counter', delta: true }, [row(0, 20), row(10_000, 5)], 10)[0].points, [[0, 2], [10_000, 0.5]])
})
test('instances of a service add up in a counter and are a mean in a gauge', () => {
  const rows = ['a', 'b'].flatMap((instance) => [row(0, 0, { instance }), row(1000, 6, { instance })])
  assert.deepEqual(linesOf({ kind: 'counter' }, rows, 1)[0].points, [[1000, 12]])
  assert.deepEqual(linesOf({ kind: 'gauge' }, rows, 1)[0].points, [[0, 0], [1000, 6]])
})
test('where a share of measurements lies', () => {
  assert.equal(quantile(0.5, [[1, 0], [2, 10], [Infinity, 10]]), 1.5)
  assert.equal(quantile(0.95, [[1, 5], [Infinity, 10]]), 1)
  assert.equal(quantile(0.5, [[1, 0], [Infinity, 0]]), null)
  const rows = [['1', 0], ['2', 10], ['+Inf', 10]].map(([label, total]) => row(0, total, { label }))
  assert.deepEqual(linesOf({ kind: 'histogram', delta: true }, rows, 1).map((line) => [line.name, line.points[0][1]]), [['shop p50', 1.5], ['shop p95', 1.95]])
})
test('a step is round and gives about as many as are asked for', () => {
  assert.equal(stepFor(3600), 30)
  assert.equal(stepFor(7 * 86_400), 7200)
})
test('how far the last run is, and how long it still takes', () => {
  const MIN = 60_000
  const done = [row(0, 90), row(MIN, 100), row(2 * MIN, 10), row(3 * MIN, 20), row(4 * MIN, 30)]
  const run = runOf(done, [row(2 * MIN, 100)], 4 * MIN + 1000, { step: 60 })
  assert.deepEqual({ ...run, speed: Math.round(run.speed * 60) }, { done: 30, of: 100, part: 0.3, began: 2 * MIN, moved: 4 * MIN, last: 4 * MIN, state: 'live', speed: 10, left: 7 * MIN })
  assert.equal(runOf(done, 30, 4 * MIN, { step: 60 }).state, 'done')
  const waits = runOf([...done, row(5 * MIN, 30), row(6 * MIN, 30)], 30, 6 * MIN, { step: 60 })
  assert.deepEqual([waits.moved, waits.last, waits.state], [4 * MIN, 6 * MIN, 'done'])
  assert.equal(runOf(done, 100, 60 * MIN, { step: 60 }).state, 'ended')
  assert.equal(runOf(done, [], 4 * MIN, { step: 60 }).part, null)
  assert.equal(runOf([], 100, 0, { step: 60 }), null)
})
test('metrics stand in groups by what their names begin with, and none is alone where others are near', () => {
  const names = ['go_gc_pauses_total', 'http.server.request.duration', 'process.cpu.time', 'process.cpu.utilization', 'process.memory.page_faults', 'process.memory.page_faults.rate', 'process.open_handles', 'process.thread.count', 'system.cpu.utilization', 'up']
  assert.deepEqual(groupsOf(names.map((name) => ({ name }))).map(({ name, metrics }) => [name, metrics.length]), [['go', 1], ['http', 1], ['process', 2], ['process.cpu', 2], ['process.memory', 2], ['system', 1], ['up', 1]])
})
