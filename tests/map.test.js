import assert from 'node:assert/strict'
import { test } from 'node:test'
import { around, callsOf, namingOf } from '../lib/calls.js'
import { boundsOf, farFrom, placesOf, waysOf } from '../lib/place.js'

const service = (name, more) => ({ name, spans: 5, failed: 0, errors: 0, live: true, ...more })
const call = (caller, called, n = 1, failed = 0) => ({ caller, called, n, failed, middle: 10, slow: 20 })
const named = (caller, target, more) => ({ caller, target, is: '', called: null, n: 1, failed: 0, middle: 10, slow: 20, ...more })
const linkOf = (map, from, to) => map.links.find((one) => one.from === from && one.to === to)
const mapOf = (pairs, alone = []) => callsOf(alone.map((name) => service(name)), pairs.map(([a, b]) => call(a, b)))
const ROOM = { width: 1600, height: 860, upright: false, size: { w: 200, h: 40 } }
const PHONE = { ...ROOM, width: 366, height: 600, upright: true }

test('who calls whom is told with calls and failures, over a circle and for one that calls itself', () => {
  const map = callsOf([service('a'), service('b', { failed: 1 }), service('c', { spans: 0 })], [call('a', 'b', 18, 1), call('b', 'a', 3, 3), call('b', 'b', 2)])
  assert.deepEqual(map.nodes.map(({ name, bad }) => [name, bad]), [['a', false], ['b', true]])
  assert.deepEqual(map.links.map(({ from, to, n, failed }) => [from, to, n, failed]).sort(), [['a', 'b', 18, 1], ['b', 'a', 3, 3], ['b', 'b', 2, 0]])
  assert.deepEqual(around(callsOf([service('d')], [call('a', 'b'), call('b', 'c'), call('c', 'a')]), 'b').links.map((one) => one.from + one.to), ['ab', 'bc'])
})
test('what sends nothing itself is drawn by its name, but a service that did not answer is that service', () => {
  const map = callsOf([service('web'), service('pay')], [call('web', 'pay', 10, 1)], [
    named('web', 'pay.example:80', { called: 'pay', n: 10 }), named('web', 'pay.example:80', { n: 4, failed: 4 }),
    named('pay', 'postgresql', { is: 'database', n: 7 }), named('pay', 'web', { n: 2 }),
    // A name to which two services answer is none of them.
    named('web', 'proxy', { called: 'pay' }), named('web', 'proxy', { called: 'web' }), named('web', 'proxy', { n: 5 })])
  const all = linkOf(map, 'web', 'pay')
  assert.deepEqual([all.n, all.failed, all.targets], [14, 5, ['pay.example:80']])
  assert.equal(linkOf(map, 'pay', 'web').n, 2)
  assert.deepEqual(map.nodes.map((one) => [one.name, one.is]).sort(), [['pay', 'service'], ['postgresql', 'database'], ['proxy', 'address'], ['web', 'service']])
})
test('only names that the store has are asked for', () => {
  assert.equal(namingOf(['span_attributes.http.route', 'span_attributes.server.port']), null)
  const all = namingOf(['span_attributes.db.system', 'span_attributes.server.address'])
  assert.deepEqual([all.database, all.database_before, all.address, all.peer], ['span_attributes.db.system', '__unnamed', 'span_attributes.server.address', '__unnamed'])
})
test('who calls stands at the left, those without calls stand together, and nobody stands on another', () => {
  const map = mapOf([['web', 'checkout'], ['web', 'stock'], ['checkout', 'stock'], ['checkout', 'pay'], ['pay', 'checkout'], ['run', 'run.a']], ['x', 'y', 'z'])
  const { at, loose, head } = placesOf(map, ROOM)
  for (const [a, b] of [['web', 'checkout'], ['checkout', 'stock'], ['checkout', 'pay'], ['run', 'run.a']]) assert.ok(at.get(a).x < at.get(b).x, `${a} ${b}`)
  assert.deepEqual([...loose].sort(), ['x', 'y', 'z'])
  assert.ok([...loose].every((id) => at.get(id).y > head.y))
  const all = [...at.values()]
  all.forEach((a, n) => all.slice(n + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 200 || Math.abs(a.y - b.y) >= 40)))
})
test('on a narrow screen each has a row, who calls above', () => {
  const { at } = placesOf(mapOf([['web', 'checkout'], ['checkout', 'pay'], ['web', 'pay']], ['x']), PHONE)
  assert.deepEqual([...at].sort((a, b) => a[1].y - b[1].y).map(([id]) => id), ['web', 'checkout', 'pay', 'x'])
  assert.equal(new Set([...at.values()].map((one) => one.x)).size, 1)
})
for (const [name, room] of Object.entries({ 'a wide screen': ROOM, 'a phone': PHONE }))
  test(`on ${name} news moves nobody, and who is new stands free beside those it is linked to`, () => {
    const pairs = [['web', 'checkout'], ['checkout', 'pay'], ['checkout', 'stock']]
    const before = placesOf(mapOf(pairs, ['x']), room)
    const after = placesOf(mapOf([...pairs, ['stock', 'web'], ['checkout', 'mail'], ['front', 'web'], ['p', 'q']], ['x', 'y']), room, before)
    for (const [id, one] of before.at) assert.deepEqual(after.at.get(id), one, id)
    assert.deepEqual([...after.at.keys()].sort(), ['checkout', 'front', 'mail', 'p', 'pay', 'q', 'stock', 'web', 'x', 'y'])
    const all = [...after.at.entries()]
    all.forEach(([a, one], n) => all.slice(n + 1).forEach(([b, other]) => assert.ok(Math.abs(one.x - other.x) >= 200 || Math.abs(one.y - other.y) >= 40, `${a} on ${b}`)))
    if (room === ROOM) assert.ok(after.at.get('front').x < after.at.get('web').x && after.at.get('mail').x === after.at.get('pay').x)
    // Who has calls for the first time leaves those without.
    const called = placesOf(mapOf([...pairs, ['web', 'x']]), room, before)
    assert.ok(!called.loose.has('x'))
  })
test('two columns without calls below a caller and its four services leave all four lines direct', () => {
  const pairs = ['stock', 'prices', 'tax', 'shipping'].map((name) => ['checkout', name])
  const map = mapOf(pairs, Array.from({ length: 13 }, (_, n) => `idle${n}`))
  const places = placesOf(map, ROOM)
  const { at, loose, size } = places
  assert.equal(new Set([...loose].map((id) => at.get(id).x)).size, 2)
  const ways = waysOf(map.links, places)
  for (const { id, from, to } of map.links) {
    const { bends, end } = ways.get(id)
    const left = at.get(from).x + size.w
    const right = at.get(to).x
    assert.deepEqual(end, [right, at.get(to).y + size.h / 2])
    for (const [x] of bends.flat()) assert.ok(x >= left && x <= right, `${from} to ${to} reaches ${x} outside ${left}..${right}`)
    assert.equal(bends.length, 1)
  }
})
test('in both directions only the boxes in the way need a gap, even where columns overlap', () => {
  const { links } = mapOf([['web', 'stock'], ['stock', 'web']])
  const at = new Map([['web', { x: 0, y: 0 }], ['stock', { x: 912, y: 60 }]])
  const routes = () => waysOf(links, { at, size: ROOM.size })
  const direct = routes()
  at.set('mail', { x: 304, y: 240 })
  at.set('search', { x: 608, y: -120 })
  // The returns box stands above stock and starts a little to its left.
  at.set('returns', { x: 820, y: 0 })
  assert.deepEqual(routes(), direct)
  at.set('pay', { x: 304, y: 0 })
  at.set('tax', { x: 428, y: 60 })
  for (const { bends, way: [turn] } of routes().values()) {
    const xs = bends.flat().map(([x]) => x)
    assert.deepEqual(xs, xs.toSorted((a, b) => turn * (a - b)))
    for (const id of ['pay', 'tax']) {
      const { x, y } = at.get(id)
      assert.ok(farFrom({ bends }, [x + ROOM.size.w / 2, y + ROOM.size.h / 2]) > ROOM.size.h / 2)
    }
  }
})
test('lines run past the services between their ends, and a circle has a line for each way', () => {
  const map = mapOf([['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd'], ['d', 'a'], ['b', 'b']])
  const places = placesOf(map, ROOM)
  const ways = waysOf(map.links, places)
  assert.equal(ways.size, 6)
  for (const { id, from, to } of map.links) {
    for (const [other, { x, y }] of places.at) if (other !== from && other !== to) assert.ok(farFrom(ways.get(id), [x + 100, y + 20]) > 20, `${from} to ${to} runs through ${other}`)
  }
  const [there, back] = [['a', 'd'], ['d', 'a']].map(([a, b]) => ways.get(linkOf(map, a, b).id))
  assert.deepEqual([there.way, back.way], [[1, 0], [-1, 0]])
  assert.notEqual(there.bends[0][0][1], back.end[1])
  // Beside each other, too, two that call each other have two lines.
  const both = mapOf([['a', 'b'], ['b', 'a']])
  const [one, other] = [...waysOf(both.links, placesOf(both, ROOM)).values()]
  assert.ok(Math.abs(one.end[1] - other.end[1]) >= 8)
  // Also where no room was kept for a line, as when it is new.
  const row = { at: new Map(['a', 'b', 'c'].map((id, n) => [id, { x: n * 304, y: 0 }])), size: ROOM.size }
  for (const pairs of [[['a', 'c']], [['c', 'a']], [['a', 'c'], ['c', 'a']]])
    for (const way of waysOf(mapOf(pairs).links, row).values()) for (const x of [310, 404, 500]) assert.ok(farFrom(way, [x, 20]) >= 25)
})
test('of services in five tiers with very many lines between them the names can still be read', () => {
  const pairs = []
  for (let a = 0; a < 60; a++) for (let b = 0; b < 60; b++) if (Math.floor(a / 12) < Math.floor(b / 12) && (a * 7 + b * 3) % 5 < 2) pairs.push([`s${a}`, `s${b}`])
  const map = mapOf(pairs)
  const { w, h } = boundsOf(placesOf(map, ROOM), map.links)
  assert.ok(Math.min(ROOM.width / w, ROOM.height / h) > 0.6, `${pairs.length} lines, ${w} by ${h}`)
})
test('150 services and 1,000 connections can still be read', () => {
  let seed = 5
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const pairs = new Map()
  while (pairs.size < 1000) { const a = Math.floor(r() * 140), b = Math.min(149, a + 1 + Math.floor(r() ** 2 * 40)); pairs.set(`${a} ${b}`, [`s${a}`, `s${b}`]) }
  const map = mapOf([...pairs.values()], Array.from({ length: 150 }, (_, n) => `s${n}`))
  for (const [room, most] of [[ROOM, 0.5], [{ ...ROOM, width: 2280, height: 560 }, 0.4]]) {
    const places = placesOf(map, room)
    const { w, h } = boundsOf(places, map.links)
    assert.ok(Math.min(room.width / w, room.height / h) > most, `${w} by ${h}`)
  }
  // Beside the rows of a phone the lines take less room than the names.
  assert.ok(boundsOf(placesOf(map, PHONE), map.links).w < 2 * ROOM.size.w)
})
