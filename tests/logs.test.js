import assert from 'node:assert/strict'
import { test } from 'node:test'
import { logBatches } from '../lib/lists.js'
import { dotSize } from '../lib/services.js'

test('only visible services share a read, each with its own allowance', () => {
  const panels = Array.from({ length: 150 }, (_, i) => ({ service: String(i), visible: i < 3, list: { most: 200 } }))
  assert.deepEqual(logBatches(panels), [{ lines: 200, services: ['0', '1', '2'], limit: 600 }])
  panels[1].list.most += 400
  panels[0].visible = false
  assert.deepEqual(logBatches(panels), [
    { lines: 600, services: ['1'], limit: 600 },
    { lines: 200, services: ['2'], limit: 200 },
  ])
  assert.deepEqual(logBatches([]), [])
})

test('activity is measured on one scale across services', () => {
  assert.ok(dotSize(3, 3000) > 0)
  assert.ok(dotSize(3, 3000) < dotSize(3000, 3000))
  assert.equal(dotSize(3, 3), dotSize(3000, 3000))
})
