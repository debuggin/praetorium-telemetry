// The map of the services in a real browser: what it tells, that it stays still, and how it is moved.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cutAtTheSide } from './cut.js'
import { on } from './open.js'

const WIDE = { viewport: { width: 1920, height: 1080 } }
const BOARD = { viewport: { width: 2536, height: 696 }, hasTouch: true }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const show = (address, options, look) => on(`show=map${address}`, options, look, '.tel-map-node')
const said = (page) => page.locator('.tel-map-about').innerText().then((text) => text.replace(/\s+/g, ' '))
const names = (page) => page.locator('.tel-map-node').evaluateAll((all) => all.map((one) => one.textContent).sort())
const node = (page, name) => page.locator(`.tel-map-node[data-id="${name}"]`)
const line = (page, from, to) => page.locator('.tel-map-line').and(page.locator(`[data-id=${JSON.stringify(JSON.stringify([from, to]))}]`))
/** Where everything stands, on the picture and on the screen. */
const places = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tel-map-node')].map((one) => { const { x, y } = one.getBoundingClientRect(); return [one.dataset.id, `${one.getAttribute('transform')} ${Math.round(x)} ${Math.round(y)}`] })))
const eye = (page) => page.locator('.tel-map-picture > g').getAttribute('transform')
/** A point of a line on the screen that no other line shares. */
const pointOf = (one, share = 0.5) => one.locator('.tel-map-way').evaluate((path, share) => {
  const { x, y } = path.getPointAtLength(path.getTotalLength() * share).matrixTransform(path.getScreenCTM())
  return [x, y]
}, share)
// While the map moves it writes a new transform on every animation frame.
const still = (page) => page.waitForFunction(async () => {
  const picture = document.querySelector('.tel-map-picture > g')
  const before = picture.getAttribute('transform')
  await new Promise(requestAnimationFrame)
  return picture.getAttribute('transform') === before
})

for (const [name, is, options] of [['the page', 'page', WIDE], ['a board', 'board', BOARD]])
  test(`${name} draws each service once, with its calls, a circle and one that calls itself`, () => show(`&is=${is}`, options, async (page) => {
    assert.deepEqual(await names(page), ['nightly.catalogue_thumbnails', 'nightly.import', 'shop.checkout', 'shop.mail', 'shop.payments', 'shop.search_suggestions', 'shop.stock', 'shop.web'])
    assert.equal(await page.locator('.tel-map-line').count(), 7)
    assert.equal(await said(page), '8 services, 7 connections Choose a line to see its calls')
    assert.match(await line(page, 'shop.checkout', 'shop.payments').getAttribute('aria-label'), /400 calls, 12 failed/)
    assert.deepEqual(await page.locator('.tel-map-line[data-failed]').evaluateAll((all) => all.map((one) => one.dataset.id).sort()), [['nightly.import', 'shop.stock'], ['shop.checkout', 'shop.payments'], ['shop.web', 'shop.checkout']].map((one) => JSON.stringify(one)))
    // The larger the part that failed, the redder, but one is enough to see it.
    const [all, some, none] = await Promise.all([['nightly.import', 'shop.stock'], ['shop.checkout', 'shop.payments'], ['shop.checkout', 'shop.stock']].map(([from, to]) => line(page, from, to).locator('.tel-map-way').evaluate((one) => {
      const c = document.createElement('canvas').getContext('2d')
      c.fillStyle = getComputedStyle(one).stroke
      c.fillRect(0, 0, 1, 1)
      const [red, green] = c.getImageData(0, 0, 1, 1).data
      return red - green
    })))
    assert.ok(all > some + 30 && some > none + 30, `${all}, ${some}, ${none}`)
    // The more calls, the stronger.
    const width = async (from, to) => Number(await line(page, from, to).locator('.tel-map-way').getAttribute('stroke-width'))
    assert.ok(await width('shop.web', 'shop.stock') > await width('shop.web', 'shop.checkout') && await width('shop.web', 'shop.checkout') > await width('nightly.import', 'shop.stock'))
    // All of it is in sight, and who calls stands at the left.
    const at = await page.evaluate(() => { const { top, bottom, left, right } = document.querySelector('.tel-map-picture').getBoundingClientRect(); return { all: [...document.querySelectorAll('.tel-map-node, .tel-map-way')].every((one) => { const box = one.getBoundingClientRect(); return box.top >= top && box.bottom <= bottom && box.left >= left && box.right <= right }), x: Object.fromEntries([...document.querySelectorAll('.tel-map-node')].map((one) => [one.dataset.id, one.getBoundingClientRect().x])) } })
    assert.ok(at.all)
    assert.ok(at.x['shop.web'] < at.x['shop.checkout'] && at.x['shop.checkout'] < at.x['shop.stock'])
  }))
test('a service has on the map the colour it has in a trace, and red at its point is for errors', () => show('', { ...WIDE, colorScheme: 'dark' }, async (page) => {
  const { edge, given, red } = await page.evaluate(async () => {
    const { coloursOf } = await import('/lib/colours.js')
    const all = [...document.querySelectorAll('.tel-map-node')]
    return { edge: all.map((one) => one.querySelector('rect').style.getPropertyValue('--edge')), given: all.map((one) => coloursOf(all.map((other) => other.dataset.id)).get(one.dataset.id)), red: all.filter((one) => getComputedStyle(one.querySelector('circle:last-child')).fill === 'rgb(242, 85, 77)').map((one) => one.dataset.id) }
  })
  assert.deepEqual(edge, given)
  assert.deepEqual(red.sort(), ['nightly.catalogue_thumbnails', 'shop.checkout', 'shop.mail', 'shop.search_suggestions', 'shop.stock'])
}))
test('what sends nothing itself is drawn as what it is, and opens nothing', () => show('&named=1', WIDE, async (page) => {
  assert.ok((await names(page)).includes('postgresql') && (await names(page)).includes('bank.example:443') && !(await names(page)).includes('checkout.example:80'))
  assert.match(await line(page, 'shop.web', 'shop.checkout').getAttribute('aria-label'), /405 calls, 17 failed/)
  assert.equal(await page.locator('.tel-map-node[data-is=database]').getAttribute('role'), null)
  await page.locator('.tel-map-node[data-is=database]').click()
  assert.equal(await page.evaluate(() => window.words().service), undefined)
  await page.mouse.click(...(await pointOf(line(page, 'shop.payments', '\nbank.example:443'))))
  await page.getByRole('button', { name: 'Show traces', exact: true }).click()
  await page.locator('.tel-calls').waitFor()
  assert.equal(await page.locator('.tel-calls').textContent(), 'Calls shop.payments → bank.example:443 ×')
  await page.waitForFunction(() => [...document.querySelectorAll('a.tel-line')].filter((one) => one.checkVisibility()).length === 1)
  await page.locator('.tel-calls').click()
  await page.waitForFunction(() => [...document.querySelectorAll('a.tel-line')].filter((one) => one.checkVisibility()).length === 30)
  assert.ok(!(await page.evaluate(() => window.asks())).includes('named_traces'))
}))
for (const [name, options] of Object.entries({ 'a wide screen': WIDE, 'a phone': PHONE }))
  test(`on ${name} nothing moves when only numbers change, and who is new finds a place`, () => show('', options, async (page) => {
    const [was, looked] = [await places(page), await eye(page)]
    await page.evaluate(() => window.calls('shop.checkout', 'shop.stock', 90_000, 4))
    await line(page, 'shop.checkout', 'shop.stock').and(page.locator('[data-failed]')).waitFor()
    await still(page)
    assert.match(await line(page, 'shop.checkout', 'shop.stock').getAttribute('aria-label'), /90,000 calls, 4 failed/)
    assert.deepEqual(await places(page), was)
    await page.evaluate(() => (window.calls('shop.mail', 'shop.stock', 5), window.calls('shop.checkout', 'shop.vouchers', 5)))
    await node(page, 'shop.vouchers').waitFor()
    await still(page)
    const now = await places(page)
    assert.ok(now['shop.vouchers'])
    for (const [id, at] of Object.entries(was)) if (id !== 'shop.mail') assert.equal(now[id], at, id)
    assert.equal(await eye(page), looked)
  }))
for (const [name, is, options] of [['the page', 'page', WIDE], ['a board', 'board', BOARD]])
  test(`on ${name} a line tells of its calls without moving anything, and leads to their traces`, () => show(`&is=${is}`, options, async (page) => {
    const was = await places(page)
    const at = await pointOf(line(page, 'shop.checkout', 'shop.payments'), 0.8)
    await (is === 'board' ? page.touchscreen.tap(at[0], at[1] - 8) : page.mouse.click(...at))
    assert.equal(await said(page), 'shop.checkout → shop.payments 400 calls 12 failed median 120 ms 95% within 900 ms Show traces Show failed ×')
    assert.deepEqual(await places(page), was)
    await page.getByRole('button', { name: 'Show traces with failed calls' }).click()
    await page.locator('.tel-calls').waitFor()
    await page.locator('a.tel-line:visible').first().waitFor()
    assert.equal(await page.locator('.tel-calls').textContent(), 'Failed calls shop.checkout → shop.payments ×')
    assert.deepEqual(await page.locator('a.tel-line:visible .lines').allTextContents(), ['POST /checkout'])
    // The way back leads to the map as it was, and without the calls there are all traces.
    await page.evaluate(() => window.set({ show: 'map', caller: '', called: '', failed: '' }))
    assert.match(await said(page), /^shop.checkout → shop.payments/)
    assert.deepEqual(await places(page), was)
    await page.getByRole('button', { name: 'Show traces', exact: true }).click()
    await page.waitForFunction(() => [...document.querySelectorAll('a.tel-line')].filter((one) => one.checkVisibility()).length === 2)
    await page.locator('.tel-calls').click()
    await page.waitForFunction(() => [...document.querySelectorAll('a.tel-line')].filter((one) => one.checkVisibility()).length === 30)
  }))
test('with another time all is laid out as if one had begun with it', () => show('', WIDE, async (page) => {
  await page.evaluate(() => (window.slow = 'spans_by_service', window.set({ last: '7d' })))
  await node(page, 'shop.archive').waitFor()
  const now = await places(page)
  await show('&last=7d', WIDE, async (other) => assert.deepEqual(now, await places(other)))
}))
test('a tap on a service leads to its own view, with those it calls and those that call it', () => show('&is=board', BOARD, async (page) => {
  await node(page, 'shop.checkout').tap()
  assert.equal(await page.evaluate(() => window.words().service), 'shop.checkout')
  assert.deepEqual(await names(page), ['shop.checkout', 'shop.payments', 'shop.stock', 'shop.web'])
  assert.equal(await said(page), 'Calls 2, called by 2 Choose a line to see its calls')
  assert.equal(await page.locator('.tel-title').textContent(), 'shop.checkout')
  await node(page, 'shop.web').tap()
  assert.equal(await page.evaluate(() => window.words().service), 'shop.web')
  await page.evaluate(() => window.set({ service: 'shop.mail' }))
  assert.equal(await page.locator('.tel-map-none').textContent(), 'No calls to or from shop.mail in this time')
}))
test('it is moved and zoomed by mouse and keys, and Show all brings all back', () => show('', WIDE, async (page) => {
  const was = await eye(page)
  // Taken by a service, which stays under the hand.
  const held = await node(page, 'shop.web').boundingBox()
  await page.mouse.move(held.x + 60, held.y + 20)
  await page.mouse.down()
  await page.mouse.move(held.x, held.y - 20, { steps: 4 })
  await page.mouse.up()
  const moved = await eye(page)
  assert.notEqual(moved, was)
  // A hand that moved the picture chose nothing, and news leaves it where the hand put it.
  assert.equal(await page.evaluate(() => window.words().service), undefined)
  assert.match(await said(page), /^8 services/)
  await page.evaluate(() => window.calls('shop.stock', 'shop.far', 5))
  await node(page, 'shop.far').waitFor()
  await still(page)
  assert.equal(await eye(page), moved)
  const at = await node(page, 'shop.stock').boundingBox()
  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, -300)
  await page.waitForFunction((moved) => document.querySelector('.tel-map-picture > g').getAttribute('transform') !== moved, moved)
  const near = await node(page, 'shop.stock').boundingBox()
  assert.ok(near.width > at.width * 1.4 && Math.abs(near.x - at.x) < 2 && Math.abs(near.y - at.y) < 2)
  await page.getByRole('button', { name: 'Show all' }).click()
  await still(page)
  await node(page, 'shop.web').focus()
  await page.keyboard.press('+')
  await still(page)
  const large = await node(page, 'shop.web').boundingBox()
  await page.keyboard.press('0')
  await still(page)
  assert.ok((await node(page, 'shop.web').boundingBox()).width < large.width)
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => window.words().service), 'shop.web')
}))
test('where lines run together each is reached by pressing again', () => show('', WIDE, async (page) => {
  const at = await pointOf(line(page, 'shop.checkout', 'shop.stock'), 0.99)
  const all = []
  for (let n = 0; n < 5; n++) {
    await page.mouse.click(...at)
    all.push((await said(page)).split(/ (?=\d|Choose)/)[0])
  }
  assert.deepEqual(all.slice(0, 3).sort(), ['nightly.import → shop.stock', 'shop.checkout → shop.stock', 'shop.web → shop.stock'])
  assert.equal(all[0], 'nightly.import → shop.stock')
  assert.deepEqual(all.slice(3), ['8 services,', all[0]])
}))
test('two fingers take the picture, and one moves it without choosing', () => show('&is=board', BOARD, async (page) => {
  const session = await page.context().newCDPSession(page)
  const send = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const was = await node(page, 'shop.stock').boundingBox()
  await send('touchStart', [900, 400], [1100, 400])
  for (let n = 1; n <= 5; n++) await send('touchMove', [900 - n * 20, 400], [1100 + n * 20, 400])
  await send('touchEnd')
  const is = await node(page, 'shop.stock').boundingBox()
  assert.ok(Math.abs(is.width / was.width - 2) < 0.05, `${was.width} to ${is.width}`)
  await send('touchStart', [900, 400])
  for (let n = 1; n <= 5; n++) await send('touchMove', [900 + n * 20, 400])
  await send('touchEnd')
  assert.ok(Math.abs((await node(page, 'shop.stock').boundingBox()).x - is.x - 100) < 12)
  assert.match(await said(page), /^8 services/)
  assert.equal(await page.evaluate(() => window.words().service), undefined)
}))
for (const width of [360, 390])
  test(`on a phone ${width} wide each service has a row that can be read, and a line tells from below`, () => show('', { ...PHONE, viewport: { width, height: 600 } }, async (page) => {
    assert.deepEqual(await page.evaluate(cutAtTheSide), [])
    const boxes = await page.locator('.tel-map-node').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()).sort((a, b) => a.y - b.y))
    boxes.slice(1).forEach((one, n) => assert.ok(one.y >= boxes[n].bottom && one.x === boxes[n].x))
    assert.ok(boxes[0].height >= 36, `${boxes[0].height}`)
    // Put the end of the line where the sheet will open, whatever the width of the service names.
    const call = line(page, 'shop.checkout', 'shop.payments')
    const [x, y] = await pointOf(call, 0.97)
    const picture = await page.locator('.tel-map-picture').boundingBox()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, picture.y + picture.height - 10)
    await page.mouse.up()
    const at = await pointOf(call, 0.97)
    await page.touchscreen.tap(...at)
    await still(page)
    const [from, to] = JSON.parse(await page.locator('.tel-map-line[aria-pressed=true]').getAttribute('data-id'))
    assert.deepEqual([from, to], ['shop.checkout', 'shop.payments'])
    assert.ok((await said(page)).startsWith(`${from} → ${to} `))
    assert.deepEqual(await page.evaluate(cutAtTheSide), [])
    const [sheet, [, end]] = [await page.locator('.tel-map-about').boundingBox(), await pointOf(call, 0.97)]
    assert.ok(at[1] > sheet.y, 'it was never in the way')
    assert.ok(end < sheet.y, 'the line that is told of is covered')
  }))
