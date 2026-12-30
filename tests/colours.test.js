import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { COLOURS, coloursOf } from '../lib/colours.js'

test('a service keeps its colour alone and among others unless two would have the same one', () => {
  // Stock and search both start at 5. Search comes first by name, even if stock was seen first.
  const names = ['shop.web', 'shop.checkout', 'shop.stock', 'shop.payments', 'shop.mail', 'shop.search_suggestions']
  const all = coloursOf(names)
  assert.deepEqual(all, coloursOf(names.toReversed()))
  for (const name of names) {
    const own = coloursOf([name]).get(name)
    if (name === 'shop.stock') {
      assert.equal(own, all.get('shop.search_suggestions'))
      assert.equal(all.get(name), 'var(--tel-service-6)')
    } else assert.equal(all.get(name), own)
  }
})

test('64 different names get 64 different colours, then colours repeat', () => {
  const names = Array.from({ length: 65 }, (_, n) => `service ${n}`)
  assert.equal(COLOURS, 64)
  for (let n = 1; n <= names.length; n++) {
    const all = coloursOf(names.slice(0, n))
    assert.equal(all.size, n)
    assert.equal(new Set(all.values()).size, Math.min(n, COLOURS))
  }
})

test('names are spread over all colours', () => {
  const each = Map.groupBy(Array.from({ length: 100 * COLOURS }, (_, n) => coloursOf([`team-${n % 7}.service-${n}`]).values().next().value), (one) => one)
  assert.equal(each.size, COLOURS)
  assert.ok([...each.values()].every((all) => all.length > 60 && all.length < 145), [...each.values()].map((all) => all.length).join())
})

// OKLab coordinates of Praetorium's card, red and ember, in the order of light-dark() in plugin.css.
const looks = [
  { card: [0.984761, -0.000479, 0.005367], red: [0.501358, 0.168163, 0.073622], ember: [0.585565, 0.137209, 0.116034], least: 0.03760210117 },
  { card: [0.196601, 0.001096, -0.003813], red: [0.660458, 0.173430, 0.087283], ember: [0.724725, 0.126463, 0.131131], least: 0.0392706366 },
]
const lab = ([l, c, h]) => [l, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)]
const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]))

test('service colours stay apart, clear of red and ember, and equally quiet on each card', async () => {
  const css = await readFile(new URL('../plugin.css', import.meta.url), 'utf8')
  const sets = [...css.matchAll(/--tel-service-(\d+): light-dark\(oklch\(([\d. ]+)\), oklch\(([\d. ]+)\)\)/g)]
  assert.deepEqual(sets.map((one) => Number(one[1])), Array.from({ length: COLOURS }, (_, i) => i))
  for (const [theme, { card, red, ember, least }] of looks.entries()) {
    const all = sets.map((one) => lab(one[theme + 2].split(' ').map(Number)))
    const mean = card.map((_, k) => all.reduce((sum, one) => sum + one[k], 0) / all.length)
    for (const [i, one] of all.entries()) {
      const name = `${theme ? 'dark' : 'light'} service ${i}`
      // The first twelve are the clearest set at the 8 px point size. A clash takes the next free slot.
      const gap = i < 12 ? 0.0651 : least
      for (let j = 0; j < i; j++) assert.ok(apart(one, all[j]) >= gap, `${name} too close to ${j}`)
      assert.ok(apart(one, all[(i + 1) % COLOURS]) >= 0.0867, `${name} too close to its neighbour`)
      assert.ok(apart(one, red) >= 0.1118 && apart(one, ember) >= 0.1118, `${name} too close to a status`)
      assert.ok(apart(one, card) >= 0.35 && apart(one, card) <= 0.49, `${name} too faint or strong on the card`)
      assert.ok(apart(one, mean) <= 0.128, `${name} stands out from the rest`)
    }
  }
})
