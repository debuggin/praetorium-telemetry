import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { COLOURS, coloursOf } from '../lib/colours.js'

const NAMES = ['shop.web', 'shop.checkout', 'shop.stock', 'shop.payments', 'shop.mail', 'shop.search', 'nightly.import', 'nightly.thumbnails', 'shop.returns', 'shop.vouchers']

test('a service has the same colour alone, among others and in any order', () => {
  const alone = new Map(NAMES.map((name) => [name, coloursOf([name]).get(name)]))
  for (const some of [NAMES, NAMES.toReversed()]) {
    const all = coloursOf(some)
    // Only one that would have the colour of another there has the next free one.
    for (const [name, colour] of all) if (colour !== alone.get(name)) assert.ok([...all].some(([other, its]) => other < name && its === alone.get(name)) || [...alone].some(([other, its]) => other !== name && its === alone.get(name)), name)
    assert.deepEqual([...coloursOf(NAMES)].sort(), [...all].sort())
  }
})
test('no two services that are seen together have the same colour, as long as there are enough', () => {
  for (let n = 1; n <= COLOURS; n++) assert.equal(new Set(coloursOf(NAMES.slice(0, n)).values()).size, n)
  assert.equal(coloursOf(Array.from({ length: 30 }, (_, n) => `service ${n}`)).size, 30)
})
test('names are spread over all colours', () => {
  const each = Map.groupBy(Array.from({ length: 1000 }, (_, n) => coloursOf([`team-${n % 7}.service-${n}`]).values().next().value), (one) => one)
  assert.equal(each.size, COLOURS)
  assert.ok([...each.values()].every((all) => all.length > 60 && all.length < 145), [...each.values()].map((all) => all.length).join())
})
test('the colours are equally light and strong, well apart, and none is near the red or the ember', async () => {
  const css = await readFile(new URL('../plugin.css', import.meta.url), 'utf8')
  const sets = [...css.matchAll(/--tel-service-\d+: light-dark\(oklch\(([\d. ]+)\), oklch\(([\d. ]+)\)\)/g)].map(([, ...both]) => both.map((one) => one.split(' ').map(Number)))
  assert.equal(sets.length, COLOURS)
  const point = ([l, c, h]) => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
  const apart = (a, b) => Math.hypot(...point(a).map((v, k) => v - point(b)[k]))
  // The red and the ember of Praetorium in OKLCH.
  for (const [n, others] of [[0, [[0.507, 0.176, 23], [0.587, 0.184, 41]]], [1, [[0.661, 0.193, 26], [0.733, 0.187, 47]]]]) {
    const all = sets.map((both) => both[n])
    assert.equal(new Set(all.map(([l, c]) => `${l} ${c}`)).size, 1)
    all.forEach((a, k) => all.slice(k + 1).forEach((b) => assert.ok(apart(a, b) >= 0.05, `${a} and ${b}: ${apart(a, b)}`)))
    for (const other of others) for (const one of all) assert.ok(apart(one, other) > 0.1, `${one} is near ${other}`)
  }
})
