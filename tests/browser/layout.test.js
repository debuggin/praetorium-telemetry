// How the page, the cards on a board and the details lie in a real browser: `npm install`, then `npm run test:browser`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { from, to } from '../histogram.js'
import { cutAtTheSide } from './cut.js'
import { uneven } from './level.js'
import { on } from './open.js'

/** Scrolling brings more cards into sight. Each gets its chart when the observer sees it. */
const charts = (page) => page.waitForFunction(() => {
  const list = document.querySelector('.tel-page')
  if (!list) return true
  const view = list.getBoundingClientRect()
  return [...list.querySelectorAll('.tel-place')].every((card) => {
    const box = card.getBoundingClientRect()
    return box.bottom <= view.top || box.top >= view.bottom || card.querySelector('.tel-chart svg')
  })
})

/** What is painted counts: a curve is drawn anew in the frame in which its room changes, and between the two it has the old size. */
const level = async (page) => {
  await charts(page)
  await page.addScriptTag({ content: `window.uneven ??= ${uneven}` })
  assert.deepEqual(await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => done(window.uneven())
    port2.postMessage(0)
  }))), [])
}
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
for (const hasTouch of [false, true]) {
  test(`docked services use the host's width and row height with ${hasTouch ? 'touch' : 'a mouse'}`, () =>
    on('services=3', { viewport: { width: 2560, height: 720 }, hasTouch }, async (page) => {
      const side = page.locator('.tel-side')
      const rows = side.getByRole('group', { name: 'Services' }).getByRole('button')
      const height = hasTouch ? 38 : 30
      await page.addStyleTag({ content: ':root { --side-width: 300px }' })
      const label = rows.nth(1).locator('.lines')
      await label.evaluate((name) => { name.textContent = 'An unusually long name for the shop next to the northern harbour' })
      assert.equal(await rows.first().evaluate((row) => row.offsetHeight), height)
      assert.equal(await side.evaluate((list) => list.offsetWidth), 300)
      assert.equal(await rows.nth(1).evaluate((row) => row.offsetHeight), height)
      assert.ok(await label.evaluate((name) => name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow === 'ellipsis'))
    }, '.tel-side .tel-part'))
}

for (const histogram of ['delta', 'cumulative']) {
  const detail = `is=details&id=duration_bucket//${from}-${to}&histogram=${histogram}`
  test(`the ${histogram} histogram shows each cell, the open end and the selected time's bars`, () => on(detail, { viewport: { width: 620, height: 800 }, timezoneId: 'UTC' }, async (page) => {
    const plot = page.locator('.tel-heat')
    const caption = page.locator('.tel-scale > span').first()
    assert.equal(await caption.textContent(), 'Per 30 s')
    assert.equal(await plot.locator('path, line, polyline').count(), 0)
    assert.match(await plot.textContent(), /> 10 ms/)
    const cells = await plot.locator('svg > rect').evaluateAll((all) => all.map((one) => {
      const { x, y, width, height } = one.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2, fill: getComputedStyle(one).fill }
    }).sort((a, b) => a.x - b.x || a.y - b.y))
    assert.equal(cells.length, 6)
    assert.equal(new Set(cells.map((cell) => cell.fill)).size, 6)
    const reading = page.locator('.tel-reading')
    const bars = () => page.locator('.tel-spread text').allTextContents()
    const expected = [2, 5, 3, 10, 8, 4]
    for (const [i, { x, y }] of cells.entries()) {
      await page.mouse.move(x, y)
      const text = await reading.textContent()
      assert.equal(await caption.textContent(), i < 3 ? '00:45:00' : '01:00:00')
      assert.ok(text.includes(['> 10 ms', '2 ms – 10 ms', '≤ 2 ms'][i % 3]), text)
      assert.ok(text.includes(`${expected[i]} of ${i < 3 ? 10 : 22}`), text)
      assert.deepEqual(await bars(), (i < 3 ? ['2', '5', '3'] : ['10', '8', '4']))
    }
    await page.mouse.move((cells[0].x + cells[3].x) / 2, cells[0].y)
    assert.match(await reading.textContent(), /No values/)
    assert.deepEqual(await bars(), [])
    await page.mouse.click(cells[1].x, cells[1].y)
    await page.mouse.move(0, 0)
    assert.match(await reading.textContent(), /5 of 10 · 50%/)
    const services = page.getByLabel('Service', { exact: true })
    assert.deepEqual(await services.locator('option').allTextContents(), ['All services', 'shop.stock', 'shop.web'])
    await services.selectOption('shop.web')
    assert.match(await reading.textContent(), /4 of 8 · 50%/)
    await level(page)
  }))
}
test('a finger on a histogram card reads the cell without opening the details', () => on(`top=duration&from=${from}&to=${to}&histogram=delta`, PHONE, async (page) => {
  const plot = page.locator('.tel-heat')
  await plot.scrollIntoViewIfNeeded()
  const { x, y, width, height } = await plot.locator('svg > rect').first().boundingBox()
  await page.touchscreen.tap(x + width / 2, y + height / 2)
  assert.match(await page.locator('.tel-reading').textContent(), /> 10 ms\d+ of \d+ · [\d.]+%/)
  assert.equal(new URL(page.url()).hash, '')
  await level(page)
}))
test('a narrow histogram keeps the ticks of its neighbours, both ends and the full step width', () => on(
  `top=duration&from=${from + 240000}&to=${to + 240000}&histogram=delta`, { viewport: { width: 2800, height: 720 } }, async (page) => {
    // Eight narrow cards beside the service list.
    await page.locator('.tel-metric').nth(1).locator('.tel-chart svg').waitFor()
    assert.equal(await page.locator('.tel-metrics').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length), 8)
    const ticks = (n) => page.locator('.tel-metric').nth(n).locator('svg text[text-anchor=middle]').allTextContents()
    assert.equal((await ticks(1)).length, 2)
    assert.deepEqual(await ticks(0), await ticks(1))
    const plot = page.locator('.tel-heat')
    const cells = await plot.locator('svg > rect').evaluateAll((all) => all.map((one) => one.getBBox()).sort((a, b) => a.x - b.x).map(({ x, width }) => ({ x, width })))
    assert.ok(Math.abs((cells[3].x - cells[0].x) / 30 - cells[0].width) < 0.01)
    // Even when there isn't room to label every range.
    await page.evaluate(() => {
      const rows = window.histogram[1]['']
      for (const row of rows) if (row.le === '1e999') row.lower_bound = 4096
      const bounds = [10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 64, 128, 256, 384, 512, 1024]
      bounds.slice(1).forEach((le, i) => rows.push({ ...rows[0], lower_bound: bounds[i], le, n: 0 }))
      rows.push({ ...rows[0], lower_bound: 1024, le: 2048, n: 167 }, { ...rows[0], lower_bound: 2048, le: 4096, n: 1001 })
      window.grow(1)
    })
    const labels = await plot.locator('text[text-anchor=end]').allTextContents()
    assert.ok(labels.length < 20)
    assert.deepEqual([labels[0], labels.at(-1)], ['> 4096 ms', '≤ 2 ms'])
    const before = await plot.boundingBox()
    const cell = await plot.locator('svg > rect').nth(3).boundingBox()
    await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2)
    assert.match(await page.locator('.tel-reading').first().textContent(), /^1024 ms – 2048 ms167 of 1,178/)
    assert.deepEqual(await plot.boundingBox(), before)
    await level(page)
  }))
const SCREENS = { '1920 by 1080': [{ viewport: { width: 1920, height: 1080 } }, 4], '2560 by 720': [{ viewport: { width: 2560, height: 720 } }, 4], '3840 by 2160': [{ viewport: { width: 3840, height: 2160 } }, 8], 'half a screen': [{ viewport: { width: 980, height: 1000 } }, 2], 'a phone': [PHONE, 1] }

for (const [name, [options, columns]] of Object.entries(SCREENS)) {
  test(`on ${name} all cards stand in one grid, and level`, () => on('', options, async (page) => {
    await level(page)
    assert.equal(await page.locator('.tel-metrics').evaluate((one) => getComputedStyle(one).gridTemplateColumns.split(' ').length), columns)
    const lefts = await page.locator('.tel-metric').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().left)))
    assert.equal(new Set(lefts).size, columns)
    assert.ok(lefts.length >= 4 && lefts.length % columns === 0, `${lefts.length} cards in ${columns} columns`)
  }))
  test(`on ${name} all metrics stand in groups, and level`, () => on('', options, async (page) => {
    for (let n = 0; n < 4; n++) {
      await level(page)
      await page.locator('.tel-page').evaluate((one) => (one.scrollTop += one.clientHeight * 0.8))
    }
  }))
}
test('groups and the metrics in them go by name, after those of the settings', () => on('top=shop.orders.c_waiting_for_a_very_long_time_per_sec', { viewport: { width: 1920, height: 1080 } }, async (page) => {
  await page.locator('.tel-page').evaluate((one) => (one.scrollTop = one.scrollHeight))
  await page.locator('.tel-place').nth(31).waitFor({ state: 'attached' })
  const said = await page.locator('.tel-place').evaluateAll((all) => all.flatMap((one) => {
    const [group, name] = ['.tel-group', 'header a'].map((what) => one.querySelector(what))
    return [...(group.firstChild ? [`# ${group.firstChild.textContent} ${group.lastChild.textContent}`] : []), name.textContent]
  }))
  assert.deepEqual(said.filter((one) => one[0] === '#'), ['# On top 1', '# nightly.rows 2', '# process 2', '# process.cpu 5', '# process.io 4', '# process.memory 4', '# shop.orders 13', '# system 1'])
  assert.deepEqual(said.slice(1, 5), ['shop.orders.c_waiting_for_a_very_long_time_per_sec', '# nightly.rows 2', 'nightly.rows.progress_ratio', 'nightly.rows.written'])
}))
for (const services of [1, 3])
  for (const [name, [options]] of Object.entries(SCREENS))
    test(`on ${name} the chart of ${services} services spans the grid`, () => on(`services=${services}`, options, async (page) => {
      await level(page)
      const width = (selector) => page.locator(selector).evaluate((one) => one.clientWidth)
      assert.ok(Math.abs(await width('.tel-services') - await width('.tel-metrics')) <= 2)
      assert.equal(await page.locator('button.tel-service').count(), services)
    }))

/** The page beside the cards of a board, with the choices at its left. */
const BOARD = { 'a wide board': [{ viewport: { width: 2536, height: 696 }, hasTouch: true }, 4], 'a large board': [{ viewport: { width: 3816, height: 2136 }, hasTouch: true }, 8], 'an upright board': [{ viewport: { width: 1056, height: 1896 }, hasTouch: true }, 2], 'a phone': [PHONE, 1] }
const part = (page, name) => page.locator('.tel-part').filter({ hasText: new RegExp(`^${name}`) }).first()
const marked = (page) => page.locator('.tel-parts [aria-pressed=true] .lines, .tel-bar [aria-pressed=true]').allTextContents()
async function choose(page, name) {
  if (await page.locator('.tel-open').isVisible()) await page.locator('.tel-open').tap()
  await part(page, name).tap()
}
const pill = (page, name) => page.locator('.tel-bar').getByRole('button', { name, exact: true })
for (const [name, [options, columns]] of Object.entries(BOARD)) {
  test(`${name} shows all metrics at once, without a gap down to the last`, () => on('is=board', options, async (page) => {
    assert.deepEqual(await marked(page), ['All services', 'Metrics', '1 hour'])
    assert.equal(await page.locator('.tel-metrics').evaluate((one) => getComputedStyle(one).gridTemplateColumns.split(' ').length), columns)
    // Further ones come by scrolling alone.
    for (let n = 0; n < 40; n++) {
      await level(page)
      const list = page.locator('.tel-page')
      await list.evaluate((one) => (one.scrollTop += one.clientHeight * 0.8))
      await page.waitForFunction(() => {
        const list = document.querySelector('.tel-page')
        return list.querySelector('.tel-further').hidden || list.scrollTop + list.clientHeight < list.scrollHeight - 1
      })
      if (await list.evaluate((one) => one.scrollTop + one.clientHeight >= one.scrollHeight - 1)) break
    }
    await level(page)
    assert.equal(await page.locator('.tel-metric').count(), 32)
  }))
  test(`on ${name} each option is a finger large, shows its kind alone, and the other choices stay`, () => on('is=board', options, async (page) => {
    if (await page.locator('.tel-open').isVisible()) await page.locator('.tel-open').tap()
    for (const h of await page.locator('.tel-side:not([popover]) .tel-part:visible').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height))) assert.equal(h, 38)
    for (const h of await page.locator('.tel-side[popover] .tel-part:visible, .tel-bar .pill:visible, .tel-metric').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height))) assert.ok(h >= 44, String(h))
    await part(page, 'shop.stock').tap()
    await pill(page, '6 hours').tap()
    assert.deepEqual(await marked(page), ['shop.stock', 'Metrics', '6 hours'])
    await choose(page, 'Logs')
    await page.locator('.tel-log .tel-line').first().waitFor()
    assert.deepEqual(await marked(page), ['shop.stock', 'Logs', '6 hours', 'All'])
    assert.equal(await page.locator('.tel-line:visible').count(), 30)
    assert.equal(await page.locator('.tel-metric:visible').count(), 0)
    await pill(page, 'Errors').tap()
    assert.deepEqual(await marked(page), ['shop.stock', 'Logs', '6 hours', 'Errors'])
    await choose(page, 'Traces')
    assert.deepEqual(await marked(page), ['shop.stock', 'Traces', '6 hours'])
    assert.match(await page.locator('.tel-line:visible').first().textContent(), /POST/)
    assert.equal(await page.locator('[aria-label=Level]').count(), 0)
    await choose(page, 'Metrics')
    assert.ok(await page.locator('.tel-metric').first().isVisible())
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }))
}
for (const width of [360, 390]) {
  const phone = { ...PHONE, viewport: { width, height: 844 } }
  test(`on a phone ${width} wide Last heard stays on one line after a service falls silent`, () => on('', phone, async (page) => {
    await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 208_000))
    await page.evaluate(() => window.grow(1))
    const time = page.locator('button.tel-service > time').first()
    assert.match(await time.textContent(), /^3 min/)
    const lines = await time.evaluate((cell) => {
      const text = document.createRange()
      text.selectNodeContents(cell)
      return text.getClientRects().length
    })
    assert.equal(lines, 1)
    assert.deepEqual(await page.evaluate(cutAtTheSide), [])
  }))
  for (const show of ['metrics', 'traces', 'logs']) {
    test(`on a phone ${width} wide nothing above the ${show} of a service is cut`, () => on(`service=shop.search_suggestions&show=${show}`, phone, async (page) => {
      assert.deepEqual(await page.evaluate(cutAtTheSide), [])
      const buttons = await page.locator('.tel-pills .choices > button').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().width)))
      assert.equal(new Set(buttons).size, 1)
    }, { metrics: '.tel-chart svg', traces: '.tel-line', logs: '.tel-logs .tel-nothing' }[show]))
  }
  // Praetorium's panel leaves 46 pixels less to the details.
  test(`on a phone ${width} wide nothing above a histogram is cut`, () => on(`is=details&id=duration_bucket//${from}-${to}&histogram=delta`, { ...PHONE, viewport: { width: width - 46, height: 844 } }, async (page) => {
    assert.deepEqual(await page.evaluate(cutAtTheSide), [])
  }))
}
/** How far the page's clock is from the browser's: between these two. */
const offset = (page) => page.evaluate(async () => {
  const { now } = await import('/lib/store.js')
  const [before, is, after] = [Date.now(), now(), Date.now()]
  return [is - after, is - before]
})
for (const ahead of [0, -300_000, 300_000])
  test(`a page that is seen long after its board was opened has the store's time, ${ahead / 60_000} minutes ahead of the browser's`, () => on(`is=board&held=*&ahead=${ahead}`, BOARD['a wide board'][0], async (page) => {
    const waited = 1000
    await page.waitForTimeout(waited)
    assert.equal(await page.locator('.tel-service').count(), 0)
    await page.evaluate(() => window.lets())
    await page.locator('.tel-metric .tel-chart svg').first().waitFor()
    const [low, high] = await offset(page)
    // Where both clocks are the same there is nothing to put right, not by a millisecond.
    if (!ahead) assert.ok(low <= 0 && high >= 0, `${low} to ${high} ms off`)
    else assert.ok(Math.abs(low - ahead) < waited / 2, `${low} ms off instead of ${ahead}`)
  }, '.tel-side'))
test('metrics come without waiting for the spans, and an empty place says what it waits for', () => on('is=board&held=spans_by_service', BOARD['a wide board'][0], async (page) => {
  assert.equal(await page.locator('.tel-services').textContent(), 'Waiting for the store to say which services report')
  await page.evaluate(() => window.lets())
  await page.locator('button.tel-service').first().waitFor()
  assert.equal(await page.getByText('Waiting for the store').count(), 0)
}))
test('without an answer the place of the metrics says that it waits', () => on('is=board&held=metrics_by_service', BOARD['a wide board'][0], async (page) => {
  assert.equal(await page.locator('.tel-metrics').textContent(), 'Waiting for the store to say which metrics report')
}, '.tel-metrics > *'))
const SIZE = 'top=process_memory_working_set&metric=process_memory_working_set'
for (const [name, is, options, both = true] of [['the page', 'page', { viewport: { width: 1920, height: 1080 } }], ['a page with narrow cards', 'page', { viewport: { width: 1480, height: 900 } }, false], ['a board', 'board', BOARD['a wide board'][0]], ['a phone', 'board', PHONE, false], ['a card', 'metric', { viewport: { width: 424, height: 330 } }]])
  test(`on ${name} a value of a service that has ended says how old it is, and one of now does not`, () => on(`is=${is}&${SIZE}`, options, async (page) => {
    const rows = await page.locator('.tel-legend').first().locator('.tel-key').evaluateAll((all) => all.map((row) => {
      const [name, age, value] = ['.cut', 'time', 'b'].map((one) => row.querySelector(one))
      const seen = [name, age, value].filter((one) => one.textContent && getComputedStyle(one).visibility === 'visible')
      const ends = seen.map((one) => one.getBoundingClientRect())
      return { name: name.textContent, age: age.textContent, value: value.textContent, seen: seen.includes(value),
        fits: ends.every(({ left }, n) => !n || ends[n - 1].right <= left) && ends.at(-1).right <= row.getBoundingClientRect().right + 1, room: name.clientWidth }
    }))
    assert.equal(rows.length, 6)
    for (const { name, age, value, seen, fits, room } of rows) {
      assert.equal(seen, both || !age, `${name}: ${value}`)
      assert.ok(room > 90, `${name} has ${room} px`)
      assert.match(value, /^[\d.,]+ [MG]B$/)
      // These two ended 24 minutes ago: see page.js.
      if (['shop.payments', 'nightly.import'].includes(name)) assert.match(age, /^2[45] min ago$/)
      else assert.equal(age, '', name)
      assert.ok(fits, `${name}: ${age}, ${value}`)
    }
    await level(page)
  }))
test('the one value of a card says how old it is', () => on(`is=metric&${SIZE}&service=shop.payments`, { viewport: { width: 424, height: 330 } }, async (page) => {
  assert.match(await page.locator('.tel-now').textContent(), /^[\d.,]+ [MG]B2[45] min ago$/)
}))
test('of what is not shown nothing is asked', () => on('is=board', BOARD['a wide board'][0], async (page) => {
  const asked = () => page.evaluate(() => window.asks().filter((one) => ['metric', 'traces', 'logs', 'log_panels', 'log_counts', 'calls'].includes(one)).filter((one, n, all) => all.indexOf(one) === n))
  assert.deepEqual(await asked(), ['metric'])
  await part(page, 'Traces').tap()
  await page.locator('a.tel-line').first().waitFor()
  // Traces can arrive before the grid's observer has seen the cards leave the screen.
  await page.waitForFunction(() => !window.asks().includes('metric'))
  assert.deepEqual(await asked(), ['traces'])
  await part(page, 'Logs').tap()
  await page.locator('.tel-log .tel-line').first().waitFor()
  assert.deepEqual(await asked(), ['log_counts', 'log_panels'])
  await part(page, 'Map').tap()
  await page.locator('.tel-map-node').first().waitFor()
  assert.deepEqual(await asked(), ['calls'])
}))
test('a board begins with what is now, whatever time was left there', () => on('is=board&show=logs&from=1000&to=2000', BOARD['a wide board'][0], async (page) => {
  assert.deepEqual(await marked(page), ['All services', 'Logs', '1 hour', 'All', 'Service'])
}, '.tel-line'))
test('nothing moves when the lines come, when a number grows or when one points at a curve', () => on('', { viewport: { width: 1920, height: 1080 } }, async (page) => {
  const places = () => page.evaluate(() => [...document.querySelectorAll('.tel-metric, .tel-chart, .tel-key > .cut, .tel-card')].map((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [left, top, width, height].map(Math.round).join() }))
  await charts(page)
  const was = await places()
  const heights = await page.locator('.tel-chart').first().evaluate((plot) => {
    const legend = plot.nextElementSibling
    const labels = [...legend.children]
    const drawn = plot.clientHeight
    legend.replaceChildren()
    const waiting = plot.clientHeight
    legend.append(...labels)
    return { waiting, drawn }
  })
  assert.equal(heights.waiting, heights.drawn)
  const high = await page.locator('.tel-metric').first().evaluate((one) => [one.getBoundingClientRect().height, (one.querySelector('.tel-curve').hidden = true, one.parentElement.querySelectorAll('.tel-curve').forEach((all) => (all.hidden = true)), one.getBoundingClientRect().height)])
  assert.ok(Math.abs(high[0] - high[1]) <= 1, `with lines ${high[0]}, before them ${high[1]}`)
  await page.evaluate(() => document.querySelectorAll('.tel-curve').forEach((one) => (one.hidden = false)))
  const said = await page.locator('.tel-key > b').first().textContent()
  await page.locator('.tel-chart').first().hover({ position: { x: 120, y: 60 } })
  assert.notEqual(await page.locator('.tel-key > b').first().textContent(), said)
  assert.deepEqual(await places(), was)
  await level(page)
  await page.mouse.move(5, 5)
  const first = page.locator('.tel-chart svg').first()
  const previous = await first.elementHandle()
  await page.evaluate(() => window.grow(0.3))
  await previous.waitForElementState('hidden')
  await first.waitFor()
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

const rows = (page) => page.locator('.tel-legend').first().evaluate((one) => [...one.children].map((row) => row.textContent))
const drawn = (page) => page.locator('.tel-legend').first().locator('button.tel-key').count()
for (const [lines, curves, last] of [[6, 6, null], [7, 7, null], [8, 6, 'and 2 more'], [12, 6, 'and 6 more']]) {
  for (const [name, address, viewport] of [['the page', '', { width: 1920, height: 1080 }], ['a board', 'is=metric&metric=process_memory_working_set', { width: 424, height: 330 }]])
    test(`${lines} lines on ${name}: a row for each that fits`, () => on(`${address}&lines=${lines}`, { viewport }, async (page) => {
      const all = await rows(page)
      assert.equal(all.length, Math.min(7, lines))
      assert.equal(await drawn(page), curves)
      assert.equal(all.find((one) => one.startsWith('and ')) ?? null, last)
      if (last) assert.equal(all.at(-1), last)
      await level(page)
    }))
  test(`${lines} lines at the side: all are named`, () => on(`is=details&id=process_memory_working_set&lines=${lines}`, { viewport: { width: 620, height: 1000 } }, async (page) => {
    assert.equal((await rows(page)).length, lines)
    assert.equal(await drawn(page), curves)
    await level(page)
  }))
}
for (const colorScheme of ['dark', 'light'])
  test(`seven tones are as far from each other as six, ${colorScheme}`, async () => {
    /** The smallest distance between two of them, as the eye sees it. */
    const near = (lines) => new Promise((done, failed) => on(`lines=${lines}`, { viewport: { width: 1920, height: 1080 }, colorScheme }, async (page) => done(await page.locator('.tel-legend').first().evaluate((one, lines) => {
      const seen = [...one.querySelectorAll('i')].map((dot) => {
        const { background } = dot.style
        dot.style.color = `color-mix(in oklab, ${background}, ${background})`
        return getComputedStyle(dot).color.match(/-?[\d.]+(e-?\d+)?/g).slice(0, 3).map(Number)
      })
      return seen.length === lines && Math.min(...seen.flatMap((a, n) => seen.slice(n + 1).map((b) => Math.hypot(...a.map((v, k) => v - b[k])))))
    }, lines))).catch(failed))
    const [six, seven] = [await near(6), await near(7)]
    assert.ok(six > 0.05 && seven >= six * 0.99, `six ${six}, seven ${seven}`)
  })

const logNames = (page) => page.locator('.tel-log h2').allTextContents()
for (const [name, [options, columns]] of Object.entries(BOARD)) {
  test(`log panels fill ${columns} columns without gaps on ${name}, reading only the visible rows`, () => on('is=board&show=logs&writers=139', options, async (page) => {
    assert.equal((await logNames(page)).length, 139)
    const check = async () => {
      const { visible, asked, cards } = await page.evaluate(() => {
        const grid = document.querySelector('.tel-logs').getBoundingClientRect()
        const panels = [...document.querySelectorAll('.tel-log')]
        const cards = panels.map((one) => one.getBoundingClientRect().toJSON())
        const visible = panels.filter((_, i) => cards[i].bottom >= grid.top && cards[i].top <= grid.bottom).map((one) => one.querySelector('h2').textContent)
        return { visible, cards, asked: window.reads() }
      })
      assert.equal(asked.length, 1)
      assert.ok(visible.length > 0 && visible.length < cards.length)
      assert.deepEqual(asked[0].services, visible.sort())
      assert.equal(new Set(cards.map((one) => one.left)).size, columns)
      for (const [n, card] of cards.entries()) {
        assert.equal(card.left, cards[n % columns].left)
        assert.equal(card.top, cards[n - n % columns].top)
        if (n >= columns) assert.ok(card.top > cards[n - columns].bottom)
      }
    }
    await check()
    await page.locator('.tel-logs').evaluate((one) => (one.scrollTop = one.scrollHeight))
    await page.waitForFunction(() => window.reads().some(({ services }) => services.includes(document.querySelector('.tel-log:last-child h2').textContent)))
    await check()
    await choose(page, 'Traces')
    assert.deepEqual(await page.evaluate(() => window.reads()), [])
  }, '.tel-log .tel-line'))
}

for (const [is, options] of [['board', BOARD['a wide board'][0]], ['page', { ...PHONE, colorScheme: 'light' }]]) {
  test(`log panels and the stream follow time, service and level on the ${is}`, () => on(`is=${is}&show=logs`, options, async (page) => {
    const services = ['shop.web', 'shop.checkout', 'shop.stock']
    const groups = page.locator('praetorium-filters > .choices[role=group]')
    assert.deepEqual(await groups.evaluateAll((all) => all.map((one) => one.ariaLabel)), ['Time', 'Level', 'Logs'])
    const buttons = await groups.locator('button.pill.tight:has(> span)').evaluateAll((all) => all.map((one) => {
      const { left, right, top, height, width } = one.getBoundingClientRect()
      const label = one.firstElementChild.getBoundingClientRect()
      return { left, right, top, height, width, centre: (label.left + label.right) / 2 }
    }))
    assert.equal(buttons.length, 10)
    for (const button of buttons) {
      assert.ok(Math.abs(button.width - buttons[0].width) < 1 && button.height >= 44)
      assert.ok(Math.abs(button.centre - (button.left + button.right) / 2) < 1)
      if (is === 'board') assert.equal(button.top, buttons[0].top)
    }
    const gap = (n) => buttons[n].left - buttons[n - 1].right
    if (is === 'board') assert.deepEqual([gap(1), gap(5), gap(8)], [4, 40, 40])
    assert.deepEqual(await logNames(page), services.toSorted())
    const first = page.locator('.tel-log').first()
    assert.match(await page.locator('.tel-log').last().locator('header').textContent(), /30 lines1 error$/)
    assert.doesNotMatch(await first.locator('.tel-line').first().textContent(), /shop.checkout/)
    await pill(page, '7 days').tap()
    assert.deepEqual(await logNames(page), [...services.toSorted(), 'yesterday'])
    await pill(page, 'Warnings').tap()
    assert.deepEqual(await logNames(page), services.slice(0, 2).sort())
    await pill(page, 'Errors').tap()
    assert.deepEqual(await logNames(page), services.slice(0, 1))
    await first.locator('.tel-line').first().waitFor()
    assert.equal(await first.locator('.tel-line').count(), 1)
    await pill(page, 'All').tap()
    await pill(page, 'Stream').tap()
    assert.deepEqual(await logNames(page), ['One stream'])
    await first.locator('.tel-line').first().waitFor()
    const list = await first.locator('.tel-line').allTextContents()
    assert.equal(list.length, 91)
    assert.deepEqual(list.slice(0, 3).map((line) => services.find((name) => line.includes(name))), services)
    assert.match(list.at(-1), /yesterday/)
    await choose(page, 'shop.stock')
    assert.deepEqual(await logNames(page), ['shop.stock'])
    assert.equal(await page.locator('.tel-title').textContent(), 'shop.stock')
    assert.equal(await first.evaluate((one) => one.offsetWidth === one.parentNode.clientWidth), true)
    assert.equal(await pill(page, 'Stream').count(), 0)
    await choose(page, '← Go back')
    assert.deepEqual(await logNames(page), ['One stream'])
    await pill(page, 'Service').tap()
    assert.deepEqual(await logNames(page), [...services.toSorted(), 'yesterday'])
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }, '.tel-log .tel-line'))
}

test('Show older adds traces below the finger without counting them as new', () => on('show=traces&entries=301', PHONE, async (page) => {
  const list = page.locator('.tel-list')
  const older = list.getByText('Show older')
  assert.equal(await list.locator('.tel-line').count(), 100)
  for (const total of [300, 301]) {
    await older.tap()
    assert.deepEqual(await list.evaluate((box) => [box.querySelectorAll('.tel-line').length, box.querySelector('.tel-news:not([hidden])')?.textContent]), [total, undefined])
    assert.ok(await list.evaluate((box) => box.scrollTop > 0))
  }
  assert.ok(await older.isHidden())
}, '.tel-line'))

test('log panels offer older lines only where there are more and read them independently', () => on('show=logs&entries=200&writers=2', { viewport: { width: 1920, height: 720 } }, async (page) => {
  const panels = page.locator('.tel-log')
  assert.equal(await panels.count(), 2)
  assert.equal(await panels.first().locator('.tel-line').count(), 200)
  assert.equal(await panels.locator('.tel-older:visible').count(), 0)
  await page.evaluate(() => window.writeLog('shop.checkout'))
  await panels.first().getByText('Show older').click()
  await panels.first().locator('.tel-line').nth(200).waitFor()
  assert.equal(await panels.locator('.tel-older:visible').count(), 0)
  assert.deepEqual(await page.evaluate(() => window.reads().map(({ lines, services }) => [lines, ...services]).sort()), [[200, 'shop.web'], [600, 'shop.checkout']])
}, '.tel-log .tel-line'))

test('log panels scroll independently, keep their lines under the finger and show new services', () => on('show=logs', { viewport: { width: 1920, height: 720 } }, async (page) => {
  assert.equal((await logNames(page)).length, 3)
  const lists = page.locator('.tel-log .tel-list')
  await lists.first().evaluate((one) => (one.scrollTop = 120))
  await page.waitForFunction(() => document.querySelector('.tel-log .tel-list').scrollTop === 120)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.evaluate(() => { window.writeLog('shop.checkout'); window.writeLog('shop.stock'); window.writeLog('shop.warehouse') })
  assert.ok((await logNames(page)).includes('shop.warehouse'))
  assert.deepEqual(await lists.evaluateAll((all) => all.map((one) => one.scrollTop)), [120, 0, 0, 0])
  assert.match(await lists.nth(1).locator('.tel-line').first().textContent(), /new entry/)
  assert.doesNotMatch(await lists.first().locator('.tel-line').first().textContent(), /new entry/)
  await lists.first().getByText('1 new').click()
  assert.match(await lists.first().locator('.tel-line').first().textContent(), /new entry/)
  await page.locator('.tel-filter').fill('item 1.')
  await page.waitForFunction(() => document.querySelectorAll('.tel-log').length === 1)
  assert.deepEqual(await logNames(page), ['shop.checkout'])
}, '.tel-log .tel-line'))

test('service points signal errors and the timeline uses common positions and sizes', () => on('', { colorScheme: 'dark', viewport: { width: 1920, height: 1080 } }, async (page) => {
  const shop = part(page, 'shop.checkout')
  assert.equal(await shop.count(), 1)
  assert.equal(await shop.textContent(), 'shop.checkout')
  assert.equal(await shop.locator('circle').count(), 2)
  const red = (one) => getComputedStyle(one).fill
  assert.equal(await shop.locator('circle').last().evaluate(red), 'rgb(242, 85, 77)')
  assert.notEqual(await part(page, 'shop.web').locator('circle').first().evaluate(red), 'rgb(242, 85, 77)')
  const rows = page.locator('button.tel-service')
  const sizes = await rows.evaluateAll((all) => all.map((one) => {
    const dot = one.querySelector('i').getBoundingClientRect()
    return [dot.width, dot.x + dot.width / 2, ...[...one.children].slice(2).map((cell) => cell.getBoundingClientRect().right)]
  }))
  assert.equal(sizes.length, 8)
  assert.ok(Math.max(...sizes.map(([width]) => width)) > sizes[0][0])
  for (const row of sizes) assert.deepEqual(row.slice(1), sizes[0].slice(1))
  await rows.filter({ hasText: 'shop.stock' }).click()
  assert.deepEqual(await marked(page), ['shop.stock', 'Metrics', '1 hour'])
  assert.equal(await page.locator('.tel-name').count(), 1)
  assert.equal(await page.locator('.tel-name').textContent(), 'shop.stock')
  await part(page, 'All services').click()
  assert.equal(await rows.count(), 8)
}))

test('a narrow Services widget leaves both ends of its headings visible', () => on('is=services&services=2', { viewport: { width: 656, height: 370 } }, async (page) => {
  const clipped = await page.locator('.tel-labels > span:not(.tel-dots)').evaluateAll((labels) => labels.filter((label) => {
    const text = document.createRange()
    text.selectNodeContents(label)
    const { left, right, top } = text.getBoundingClientRect()
    return [left + 1, right - 1].some((x) => document.elementFromPoint(x, top + 1) !== label)
  }).map((label) => label.textContent))
  assert.deepEqual(clipped, [])
}, '.tel-labels'))

test('the Services widget uses the timeline and opens a service', () => on('is=services', { viewport: { width: 620, height: 370 } }, async (page) => {
  assert.equal(await page.locator('button.tel-service .tel-dots').count(), 8)
  await page.locator('button.tel-service').filter({ hasText: 'shop.stock' }).click()
  assert.match(page.url(), /#live\?service=shop.stock$/)
}, '.tel-services'))

const AWAY = '.tel-away:not([hidden])'
const card = (page, table) => page.locator(`.tel-place[data-table="${table}"]`)
for (const is of ['page', 'board']) {
  const TOP = `is=${is}&top=vram,process_cpu_utilization,process_thread_count`
  const WIDE = { viewport: { width: 1920, height: 720 } }
  test(`on the ${is} a metric without a service name is drawn, its service as no name`, () => on(`${TOP}&unnamed=1`, WIDE, async (page) => {
    await card(page, 'vram').locator('.tel-chart svg').waitFor()
    await charts(page)
    assert.match(await card(page, 'vram').locator('.tel-legend').textContent(), /^no name/)
    assert.equal(await page.locator(`${AWAY}, .tel-nothing`).count(), 0)
    await level(page)
  }, '.tel-place'))
  test(`on the ${is} a metric whose query is refused says so by its name, and all others stand`, () => on(`${TOP}&refused=process_cpu_utilization`, WIDE, async (page) => {
    const bad = card(page, 'process_cpu_utilization')
    const says = 'No answer for process.cpu.utilization. store: Table is locked'
    await bad.getByRole('alert').waitFor()
    assert.equal(await bad.getByRole('alert').textContent(), says)
    await card(page, 'process_thread_count').locator('.tel-chart svg').waitFor()
    assert.equal(await page.locator(AWAY).count(), 0)
    // It comes by itself when it is answered, and a curve that was there doesn't stand for values that no longer come.
    await page.evaluate(() => window.refuses(''))
    await bad.locator('.tel-chart svg').waitFor()
    assert.equal(await page.locator('.tel-nothing').count(), 0)
    await page.evaluate(() => window.refuses('process_cpu_utilization'))
    await bad.getByRole('alert').waitFor()
    assert.equal(await bad.locator('.tel-curve').isVisible(), false)
  }, '.tel-place'))
  test(`on the ${is} the store is said to be away only when nothing comes back, and the curves stay`, () => on(TOP, WIDE, async (page) => {
    await charts(page)
    const drawn = () => page.locator('.tel-curve:visible svg').count()
    const before = await drawn()
    await page.evaluate(() => window.goes(true))
    await page.locator(AWAY).waitFor()
    assert.match(await page.locator(AWAY).textContent(), /^The store does not answer, .*connection refused$/)
    assert.equal(await drawn(), before)
    await page.evaluate(() => window.goes(false))
    await page.locator(AWAY).waitFor({ state: 'detached' })
    await page.evaluate(() => window.refuses('spans_by_service'))
    await page.locator(AWAY).waitFor()
    assert.equal(await page.locator(AWAY).textContent(), 'No answer for spans_by_service. store: Table is locked')
    assert.equal(await page.locator('.tel-off').count(), 0)
  }))
}
const CARD = { viewport: { width: 424, height: 330 } }
test('the card of a metric without a service name shows its curve and value', () => on('is=metric&metric=vram&unnamed=1', CARD, async (page) => {
  assert.match(await page.locator('.tel-now').textContent(), /^[\d.,]+ [MG]B/)
  assert.equal(await page.locator(AWAY).count(), 0)
}))
test('the card of a metric whose query is refused says so by its name', () => on('is=metric&metric=vram&unnamed=1&refused=vram', CARD, async (page) => {
  assert.equal(await page.getByRole('alert').textContent(), 'No answer for vram. store: Table is locked')
  assert.equal(await page.locator('.tel-now').textContent(), '')
}, '.tel-nothing'))
test('the details of a metric without a service name show its curve and offer no service', () => on('is=details&id=vram&unnamed=1', CARD, async (page) => {
  assert.match(await page.locator('.tel-legend').textContent(), /^no name/)
  assert.equal(await page.getByLabel('Service', { exact: true }).count(), 0)
}))
test('a long run whose query is refused says so, and the others stand', () => on('is=progress&runs=vram,nightly_rows_written&unnamed=1&refused=vram', CARD, async (page) => {
  assert.match(await page.locator('.tel-run').first().textContent(), /No answer for vram\. store: Table is locked$/)
  assert.equal(await page.getByRole('progressbar').count(), 1)
}, '.tel-run'))
