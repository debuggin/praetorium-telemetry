// How the page, the cards on a board and the details lie in a real browser: `npm install`, then `npm run test:browser`.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { uneven } from './level.js'

const root = resolve(import.meta.dirname, '../..')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
let server
let browser
before(async () => {
  server = createServer(async (asks, answer) => {
    const file = join(root, new URL(asks.url, 'http://here').pathname)
    const text = file.startsWith(root + sep) && (await readFile(file).catch(() => null))
    answer.writeHead(text ? 200 : 404, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(text || '')
  }).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  browser = await chromium.launch({ channel: 'chrome', headless: true })
})
after(async () => {
  await browser?.close()
  server?.close()
})

/** Opens a place of the plugin; what goes wrong in it fails the test. */
async function on(address, options, look) {
  const context = await browser.newContext(options)
  const wrong = []
  try {
    const page = await context.newPage()
    page.on('pageerror', (e) => wrong.push(e.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/tests/browser/page.html?${address}`)
    await page.locator('.tel-chart svg').first().waitFor()
    await page.waitForTimeout(300)
    await look(page)
    assert.deepEqual(wrong, [])
  } finally {
    await context.close()
  }
}
const level = async (page) => assert.deepEqual(await page.evaluate(uneven), [])
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const SCREENS = { '1920 by 1080': [{ viewport: { width: 1920, height: 1080 } }, 4], '2560 by 720': [{ viewport: { width: 2560, height: 720 } }, 8], '3840 by 2160': [{ viewport: { width: 3840, height: 2160 } }, 8], 'half a screen': [{ viewport: { width: 900, height: 1000 } }, 2], 'a phone': [PHONE, 1] }

for (const [name, [options, columns]] of Object.entries(SCREENS)) {
  test(`on ${name} all cards stand in one grid, and level`, () => on('', options, async (page) => {
    await level(page)
    const lefts = await page.locator('.tel-metric').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().left)))
    assert.equal(new Set(lefts).size, columns)
    assert.ok(lefts.length >= 4 && lefts.length % columns === 0, `${lefts.length} cards in ${columns} columns`)
  }))
  test(`on ${name} all metrics stand in groups, and level`, () => on('metrics=all', options, async (page) => {
    for (let n = 0; n < 4; n++) {
      await level(page)
      await page.locator('.tel-page').evaluate((one) => (one.scrollTop += one.clientHeight * 0.8))
      await page.waitForTimeout(150)
    }
  }))
}
test('groups and the metrics in them go by name, after those of the settings', () => on('metrics=all&top=shop.orders.c_waiting_for_a_very_long_time_per_sec', { viewport: { width: 1920, height: 1080 } }, async (page) => {
  await page.getByRole('button', { name: 'Show more' }).click()
  const said = await page.locator('.tel-metrics > *').evaluateAll((all) => all.map((one) => (one.matches('h3') ? `# ${one.firstChild.textContent} ${one.lastChild.textContent}` : one.querySelector('header a').textContent)))
  assert.deepEqual(said.filter((one) => one[0] === '#'), ['# On top 1', '# nightly.rows 2', '# process 2', '# process.cpu 5', '# process.io 4', '# process.memory 4', '# shop.orders 13', '# system 1'])
  assert.deepEqual(said.slice(1, 5), ['shop.orders.c_waiting_for_a_very_long_time_per_sec', '# nightly.rows 2', 'nightly.rows.progress_ratio', 'nightly.rows.written'])
}))
test('nothing moves when the lines come, when a number grows or when one points at a curve', () => on('', { viewport: { width: 1920, height: 1080 } }, async (page) => {
  const places = () => page.evaluate(() => [...document.querySelectorAll('.tel-metric, .tel-chart, .tel-key > .cut, .tel-card')].map((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [left, top, width, height].map(Math.round).join() }))
  const was = await places()
  const high = await page.locator('.tel-metric').first().evaluate((one) => [one.getBoundingClientRect().height, (one.querySelector('.tel-curve').hidden = true, one.parentElement.querySelectorAll('.tel-curve').forEach((all) => (all.hidden = true)), one.getBoundingClientRect().height)])
  assert.ok(Math.abs(high[0] - high[1]) <= 1, `with lines ${high[0]}, before them ${high[1]}`)
  await page.evaluate(() => document.querySelectorAll('.tel-curve').forEach((one) => (one.hidden = false)))
  const said = await page.locator('.tel-key > b').first().textContent()
  await page.locator('.tel-chart').first().hover({ position: { x: 120, y: 60 } })
  assert.notEqual(await page.locator('.tel-key > b').first().textContent(), said)
  assert.deepEqual(await places(), was)
  await level(page)
  await page.mouse.move(5, 5)
  await page.evaluate(() => window.grow(0.3))
  await page.waitForTimeout(200)
  assert.deepEqual(await places(), was)
}))
test('pointing at a name brings its line out, and a press hides it', () => on('is=details&id=process_cpu_utilization', { viewport: { width: 620, height: 1000 } }, async (page) => {
  const key = page.locator('button.tel-key').nth(2)
  const dim = () => page.locator('.tel-chart path[opacity]').count()
  assert.equal(await dim(), 0)
  await key.hover()
  assert.ok((await dim()) > 0)
  await key.click()
  assert.equal(await key.getAttribute('aria-pressed'), 'false')
  assert.equal(await key.locator('b').textContent(), '')
  // All eight are named, also the two that have no line.
  assert.equal(await page.locator('.tel-key').count(), 8)
  await level(page)
}))
for (const [width, height] of [[424, 196], [864, 430], [194, 130], [620, 370]])
  test(`a card on a board of ${width} by ${height} is level and has a curve`, () => on('is=metric&metric=process_memory_working_set', { viewport: { width, height } }, async (page) => {
    await level(page)
    const [chart, card] = await page.evaluate(() => ['.tel-chart', 'main'].map((one) => document.querySelector(one).getBoundingClientRect().height))
    assert.ok(chart >= card * 0.45, `the curve has ${chart} of ${card}`)
    assert.ok(await page.evaluate(() => document.querySelector('.tel-legend').getBoundingClientRect().bottom <= innerHeight + 1))
  }))
