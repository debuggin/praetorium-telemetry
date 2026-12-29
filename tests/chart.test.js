import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rowsOf, widest } from '../lib/chart.js'
import { measured } from '../lib/words.js'

test('room is kept for the longest value a scale can have', () => {
  const says = (unit) => (value) => measured(value, unit)
  for (const [unit, top] of [['By', 16 * 1024 ** 3], ['{op}/s', 40_000], ['s', 600], ['%', 100]]) {
    const room = widest(says(unit), top)
    for (let n = 1; n <= 200; n++) assert.ok(says(unit)((top * n) / 200).length <= room + 1, `${says(unit)((top * n) / 200)} in ${room}`)
  }
})
test('lines beyond the six that are drawn take one row together', () => assert.deepEqual([1, 6, 7, 40].map(rowsOf), [1, 6, 7, 7]))
