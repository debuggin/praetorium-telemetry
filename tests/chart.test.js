import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ageOf, drawnOf, rowsOf, widest } from '../lib/chart.js'
import { measured } from '../lib/words.js'

test('room is kept for the longest value a scale can have', () => {
  const says = (unit) => (value) => measured(value, unit)
  for (const [unit, top] of [['By', 16 * 1024 ** 3], ['{op}/s', 40_000], ['s', 600], ['%', 100]]) {
    const room = widest(says(unit), top)
    for (let n = 1; n <= 200; n++) assert.ok(says(unit)((top * n) / 200).length <= room + 1, `${says(unit)((top * n) / 200)} in ${room}`)
  }
})
test('seven lines have a row each, and of more the last row never tells of one alone', () => {
  assert.deepEqual([1, 6, 7, 8, 12].map(rowsOf), [1, 6, 7, 7, 7])
  assert.deepEqual([1, 6, 7, 8, 12].map(drawnOf), [1, 6, 7, 6, 6])
})
test('a value of now has no age, and an old one tells it in few letters', () => {
  const MIN = 60_000
  assert.deepEqual([0, 3, 3.1, 59.9, 119, 1439, 5000].map((min) => ageOf(min * MIN)), ['', '', '3 min ago', '59 min ago', '1 h ago', '23 h ago', '3 d ago'])
})
