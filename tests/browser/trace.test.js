// A trace in the whole place of a page, and a line of a log beside its trace.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { on } from './open.js'
import { overlap } from './overlap.js'
import { BEGAN } from './traces.js'

const of = (id, more = '') => `trace=${id}/${BEGAN - 1000}${more}`
const DESK = { viewport: { width: 1920, height: 1080 } }
const BOARD = { viewport: { width: 2536, height: 696 }, hasTouch: true }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const ROW = '.tel-row.tel-chosen .tel-span-bar'
const row = (page, name) => page.locator('.tel-row').filter({ has: page.locator('.tel-span-name > .cut', { hasText: new RegExp(`^${name}$`) }) }).first()
const names = (page) => page.locator('.tel-row').evaluateAll((all) => all.map((one) => {
  const equal = /, ([\d,]+) equal spans/.exec(one.getAttribute('aria-label'))?.[1]
  return `${' '.repeat(Math.max(0, Number(one.getAttribute('aria-level')) - 1))}${one.querySelector('.tel-span-name > .cut')?.textContent ?? `(${one.textContent})`}${equal ? ` x${equal}` : ''}`
}))
const chosen = (page) => page.locator('.tel-chosen .tel-span-name > .cut').textContent()
const said = (page) => page.locator('.tel-about h2').textContent()
// The waterfall replaces rows and ticks as marks arrive. Look up and measure everything in the same browser turn.
const boxes = (page, ...selectors) => page.evaluate((selectors) => selectors.map((target) => {
  const [selector, text] = Array.isArray(target) ? target : [target]
  const matches = [...document.querySelectorAll(selector)].filter((one) => text === undefined || one.textContent === text)
  if (matches.length !== 1) throw new Error(`Expected one ${selector}, found ${matches.length}`)
  return matches[0].getBoundingClientRect().toJSON()
}), selectors)
/** The times at the head of the bars, in seconds. */
const times = async (page) => (await page.locator('.tel-ticks > span:not(.tel-longest)').allTextContents()).map((one) => parseFloat(one.replace(',', '')) / (one.endsWith(' ms') ? 1000 : 1))
/** Scrolling moves the old rows before the waterfall draws the ones at the new position. */
async function scrollRows(page, top) {
  await page.locator('.tel-fall-list').evaluate((list, top) => { list.scrollTop = top === 'end' ? list.scrollHeight : top }, top)
  await page.waitForFunction(() => {
    const list = document.querySelector('.tel-fall-list')
    const room = list.querySelector('.tel-room')
    const first = room.firstElementChild
    const last = room.lastElementChild
    return first && first.offsetTop <= list.scrollTop &&
      last.offsetTop + last.offsetHeight >= Math.min(room.offsetHeight, list.scrollTop + list.clientHeight)
  })
}
/** Draws over a part of the time, from one share of the trace to another. */
const part = async (page, from, to) => {
  const { x, y, width } = await page.locator('.tel-ticks').evaluate((one) => ({ ...one.getBoundingClientRect().toJSON(), width: one.clientWidth - one.querySelector('.tel-longest').offsetWidth - 10 }))
  await page.mouse.move(x + width * from, y + 12)
  await page.mouse.down()
  await page.mouse.move(x + width * to, y + 14, { steps: 5 })
  // Capture the first draw before a scroll event or a store answer can replace it.
  await page.evaluate(() => {
    const fall = document.querySelector('.tel-fall')
    const observer = new MutationObserver(() => {
      if (!fall.classList.contains('tel-near')) return
      observer.disconnect()
      window.firstRows = Array.from(fall.querySelectorAll('.tel-row'), (row) => row.dataset.key ?? row.textContent)
    })
    observer.observe(fall, { attributes: true, attributeFilter: ['class'] })
  })
  await page.mouse.up()
  return page.evaluate(() => window.firstRows)
}
const button = (page, name) => page.getByRole('button', { name, exact: true })

for (const touch of [false, true])
  for (const width of [330, 390, 424, 470, 560, 700, 900, 1160, 1920, 2536])
    test(`no bar and no letter share a place, ${width} wide${touch ? ', by finger' : ''}`, () => on(of('checkout', `&at=deep18${touch ? '&touch=1' : ''}`), { viewport: { width, height: 1000 }, hasTouch: touch }, async (page) => {
      await page.locator('.tel-about .tel-section').first().waitFor()
      for (const top of ['end', 0]) {
        await scrollRows(page, top)
        const { n, wrong } = await page.evaluate(overlap)
        assert.deepEqual(wrong, [])
        assert.ok(n > 5, `${n} bars were looked at`)
        // Bars stand on the scale of the head with their times beside them, and however deep a name is, a part of its column is its own.
        const uneven = await page.evaluate(() => {
          const box = (one) => one.getBoundingClientRect()
          const near = (a, b, says) => Math.abs(a - b) <= 1 || wrong.push(`${says}: ${a} and ${b}`)
          const head = box(document.querySelector('.tel-ticks'))
          const wrong = []
          const names = new Map()
          for (const one of document.querySelectorAll('.tel-row')) {
            const [track, cell, name, bar, says, node] = ['.tel-span-time', '.tel-span-name', '.tel-span-name > .cut', '.tel-span-bar', '.tel-took-of', '.tel-ring, .tel-point'].map((what) => one.querySelector(what))
            near(box(track).left, head.left, 'where the scale begins')
            near(box(track).width, head.width, 'how wide the scale is')
            // Name, bar and time stand on one middle line, and the bar is whole.
            const middle = (one) => (box(one).top + box(one).bottom) / 2
            if (box(track).top < box(name).bottom) near(middle(bar), middle(name), `the middle of the bar and the name of ${name.textContent}`)
            near(middle(says), middle(bar), `the middle of the time and the bar of ${name.textContent}`)
            if (box(bar).top < Math.max(box(one).top, box(track).top) || box(bar).bottom > Math.min(box(one).bottom, box(track).bottom)) wrong.push(`the bar of ${name.textContent} is cut`)
            if (Math.abs(box(says).left - box(bar).right - 10) > 1) wrong.push(`${says.textContent} is not beside its bar`)
            if (box(says).right > box(track).right + 0.5) wrong.push(`${says.textContent} is cut`)
            if (name.scrollWidth > name.clientWidth + 1 && box(name).width < box(cell).width * 0.25) wrong.push(`${name.textContent} has ${box(name).width} of ${box(cell).width}`)
            const branch = box(one.querySelector('.tel-branch'))
            if (branch.right > box(track).left && branch.bottom > box(track).top + 0.5) wrong.push(`lines run through the time of ${name.textContent}`)
            if (box(node).right > box(name).left) wrong.push(`the ring of ${name.textContent} runs into it`)
            const depth = one.getAttribute('aria-level')
            const line = Math.round(box(one.querySelector('.tel-ring, .tel-point') ?? node).left + (one.querySelector('.tel-ring') ? 0 : -7))
            names.set(depth, [...(names.get(depth) ?? []), line])
          }
          for (const [depth, all] of names) if (Math.max(...all) - Math.min(...all) > 3) wrong.push(`level ${depth} is not level: ${all}`)
          if (document.documentElement.scrollWidth > innerWidth) wrong.push('the page is wider than its window')
          return [...new Set(wrong)]
        })
        assert.deepEqual(uneven, [])
      }
    }, ROW))

test('a trace begins with the failed span at which it began, all of it told, and the way to it unfolded', () => on(of('checkout'), DESK, async (page) => {
  await page.locator('.tel-about .tel-section').first().waitFor()
  assert.equal(await chosen(page), 'ask the bank')
  assert.equal(await said(page), 'ask the bank')
  assert.deepEqual(await page.locator('.tel-way-to button').allTextContents(), ['POST /checkout', 'take the money'])
  const about = await page.locator('.tel-about').innerText()
  for (const one of ['No answer after 280 ms', '280 ms', '28%', 'peer.name', 'bank.example', 'asked again', '+90.0 ms', 'Log lines', 'The bank did not answer, so nothing was taken']) assert.ok(about.includes(one), `${one} in ${about}`)
  assert.equal(await page.evaluate(() => window.words().at ?? ''), '', 'what was not chosen by hand is not in the address')
}, ROW))
test('a trace without a failure begins with its root, and one span fills the page', () => on(of('one'), DESK, async (page) => {
  await page.locator('.tel-about .tel-section').first().waitFor()
  assert.equal(await said(page), 'GET /health')
  await page.locator('.tel-trace-log', { hasText: 'started' }).waitFor()
  // A bar over the whole width would say nothing: what it did stands there instead, in its time.
  assert.equal(await page.locator('.tel-span-bar:visible').count(), 0)
  assert.deepEqual(await page.locator('.tel-trace-log:visible').evaluateAll((all) => all.map((one) => [one.querySelector('time').textContent, one.querySelector('.lines').textContent])), [['4.00 ms', 'started'], ['30.00 ms', 'All is well']])
  const [stream, about] = await page.evaluate(() => ['.tel-stream', '.tel-about-card'].map((one) => document.querySelector(one).getBoundingClientRect().toJSON()))
  assert.ok(about.left >= stream.right && about.right > 1900)
}, '.tel-about .tel-fact'))
test('a bar stands where its span ran', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await row(page, 'ask the stock').waitFor()
  const [bar, whole, tick] = await boxes(page,
    '.tel-row[data-key="stock"] .tel-span-bar', '.tel-row[data-key="root"] .tel-span-bar', ['.tel-ticks > span', '0.5 s'])
  assert.ok(Math.abs((bar.left - whole.left) / whole.width - 0.1) < 0.002)
  assert.ok(Math.abs(bar.width / whole.width - 0.5) < 0.002)
  assert.ok(Math.abs((tick.left - whole.left) / whole.width - 0.5) < 0.002)
}, ROW))
test('equal spans are one row that unfolds, two of them are two', () => on(of('checkout', '&at=stock'), DESK, async (page) => {
  const stock = row(page, 'ask the stock')
  if (await stock.getAttribute('aria-expanded') === 'true') await stock.click()
  await stock.getByRole('button', { name: 'Unfold ask the stock' }).click()
  await row(page, 'look up an item').waitFor()
  const is = await names(page)
  assert.ok(is.includes('  look up an item x60') && is.filter((one) => one === '  read the shelf').length === 2, is.join('\n'))
  const group = row(page, 'look up an item')
  assert.match(await group.innerText(), /×60[^]*303 ms in all[^]*up to 7\.5 ms/)
  await group.click()
  await page.locator('.tel-about .tel-slow').first().waitFor()
  assert.match(await page.locator('.tel-about').innerText(), /Equal spans\s+60[^]*The slowest took\s+7\.5 ms[^]*The slowest\s+after 0\.438 s\s+7\.5 ms/)
  assert.ok(!(await names(page)).includes('   look up an item'))
  await group.locator('button.tel-node').click()
  await page.locator('.tel-row[aria-level="4"]').first().waitFor()
  assert.ok((await names(page)).filter((one) => one === '   look up an item').length > 10)
  // The slowest leads to it, in its row.
  await page.locator('.tel-about .tel-slow').first().click()
  await page.locator('.tel-chosen[data-key="item41"]').waitFor()
  assert.match(await page.locator('.tel-chosen').innerText(), /7\.5 ms/)
  assert.ok(await page.locator('.tel-chosen').isVisible())
  assert.equal((await page.evaluate(() => window.words())).at, 'item41')
}, ROW))
test('a bar is solid where its span worked itself, faint where it waited, and marked where something happened', () => on(of('checkout'), DESK, async (page) => {
  await row(page, 'ask the bank').locator('.tel-sign-event').waitFor()
  const own = (name) => row(page, name).locator('.tel-span-bar').evaluate((one) => [...one.children].map((part) => [part.style.left, part.style.width].map((n) => Math.round((parseFloat(n) / parseFloat(one.style.width)) * 100))))
  assert.deepEqual(await own('take the money'), [[0, 3], [97, 3]])
  assert.deepEqual(await own('ask the bank'), [[0, 100]])
  assert.match(await row(page, 'take the money').locator('.tel-span-bar').getAttribute('data-tip'), /^From 0\.610 s to 0\.910 s, 7% its own work$/)
  const signs = await row(page, 'ask the bank').locator('.tel-sign').evaluateAll((all) => all.map((one) => [one.className, one.dataset.tip]))
  assert.deepEqual(signs, [['tel-sign tel-sign-line', 'log line, 0.630 s'], ['tel-sign tel-sign-event', 'asked again, 0.710 s'], ['tel-sign tel-sign-line tel-sign-bad', 'log line, 0.899 s']])
  const [sign, bar] = await boxes(page, '.tel-row[data-key="bank"] .tel-sign-event', '.tel-row[data-key="bank"] .tel-span-bar')
  assert.ok(Math.abs((sign.left + sign.width / 2 - bar.left) / bar.width - 90 / 280) < 0.01)
}, ROW))
test('64 services have different bars in both looks, each matching its point or ring', () => on(of('checkout', '&at=root'), { viewport: { width: 1920, height: 4100 } }, async (page) => {
  // The shop already has five services in this trace. Make the window tall enough to see all the new rows at once.
  await page.evaluate((began) => window.adds('checkout', Array.from({ length: 59 }, (_, n) => ({
    id: `job${n}`, parent: 'root', name: 'send', service: `worker.${n}`, began, took: 5_000_000, status: 'STATUS_CODE_OK', message: '', attributes: {},
  }))), String(BigInt(BEGAN + 910) * 1_000_000n))
  await row(page, 'send').waitFor()
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme })
    // Find and measure in one turn. A live update can replace the rows between the two.
    const bars = await page.evaluate(() => [...document.querySelectorAll('.tel-row:has(.tel-own)')].map((row) => {
      const ring = row.querySelector('.tel-ring')
      const mark = ring ? getComputedStyle(ring).borderTopColor : getComputedStyle(row.querySelector('.tel-point')).backgroundColor
      return [row.querySelector('.tel-serv').textContent, mark, getComputedStyle(row.querySelector('.tel-own')).backgroundColor]
    }))
    const colours = new Map(bars.map(([service, , bar]) => [service, bar]))
    assert.equal(new Set(colours.values()).size, 64)
    for (const [service, mark, bar] of bars) {
      assert.equal(mark, bar, service)
      assert.equal(bar, colours.get(service), service)
    }
  }
}, ROW))
test('what took no time is a mark at its moment, and tells no duration', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  const at = BigInt(BEGAN + 950) * 1_000_000n
  await page.evaluate((all) => window.adds('checkout', all), Array.from({ length: 4 }, (_, n) => ({ id: `moment${n}`, parent: 'root', name: 'look at the clock', service: 'shop.web', began: String(at + BigInt(n)), took: 0, status: 'STATUS_CODE_OK', message: '', attributes: {} })))
  await scrollRows(page, 'end')
  const group = row(page, 'look at the clock')
  assert.match(await group.innerText(), /×4[^]*4 times/)
  assert.ok(!(await group.innerText()).includes('ns in all'))
  await group.locator('button.tel-node').click()
  await scrollRows(page, 'end')
  const one = page.locator('.tel-row').filter({ hasText: 'look at the clock' }).last()
  assert.equal(await one.locator('.tel-moment-of').count(), 1)
  assert.equal(await one.locator('.tel-span-bar, .tel-took-of').count(), 0)
}, ROW))
test('of a level that is not here the store says when its span worked itself', () => on(of('import', '&at=root'), DESK, async (page) => {
  await row(page, 'check it').locator('.tel-span-bar > i').first().waitFor()
  assert.ok(await page.evaluate(() => window.once().some(([query, given]) => query === 'trace_covered' && given.parents.includes('write'))))
  assert.ok((await row(page, 'check it').locator('.tel-span-bar > i').count()) >= 1)
}, ROW))
test('all is folded and unfolded at once', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await button(page, 'Fold all').click()
  assert.deepEqual(await names(page), ['POST /checkout'])
  await button(page, 'Unfold all').click()
  assert.ok((await names(page)).includes('   look up an item'))
}, ROW))
test('the arrows go from one failed span to the next, in the whole tree', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await button(page, 'The next failed span').click()
  assert.equal(await chosen(page), 'take the money')
  await button(page, 'The next failed span').click()
  assert.equal(await chosen(page), 'ask the bank')
  assert.equal(await button(page, '2 of 2 failed').getAttribute('aria-pressed'), 'false')
  assert.ok((await page.locator('.tel-row').count()) > 5)
}, ROW))
test('structured values fold as the spans do, and the whole span is copied', () => on(of('checkout'), DESK, async (page) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const parts = page.locator('.tel-parts-of').filter({ hasText: 'request' }).first()
  assert.match(await parts.innerText(), /request\s+\{2\}\s+amount\s+42\s+currency\s+EUR/)
  await parts.locator('summary').click()
  assert.ok(!(await parts.innerText()).includes('EUR'))
  await button(page, 'Copy').click()
  await page.locator('.tel-copied', { hasText: 'Copied' }).waitFor()
  const all = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))
  assert.deepEqual([all.span_id, all['span_attributes.request'].amount], ['bank', 42])
}, '.tel-parts-of'))
test('folding hides what is below, by its button and by the chosen row itself', () => on(of('checkout'), DESK, async (page) => {
  await page.locator('.tel-about .tel-section').first().waitFor()
  const pay = row(page, 'take the money')
  assert.ok((await names(page)).includes('  ask the bank'))
  await pay.locator('button.tel-node').click()
  assert.ok(!(await names(page)).includes('  ask the bank'))
  // The way to the chosen span stays in sight beside.
  assert.deepEqual(await page.locator('.tel-way-to button').allTextContents(), ['POST /checkout', 'take the money'])
  await pay.click()
  await pay.click()
  assert.ok((await names(page)).includes('  ask the bank'))
}, ROW))
test('where the time of a span went adds up, and leads there', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await page.locator('.tel-section > summary', { hasText: 'Where its time went' }).click()
  const all = await page.locator('.tel-went').evaluateAll((all) => all.map((one) => [one.querySelector('.cut').textContent, one.lastChild.textContent]))
  assert.deepEqual(all.slice(0, 2), [['ask the stock', '50%'], ['take the money', '30%']])
  const more = page.locator('.tel-about').getByRole('button', { name: /^Show all/ })
  if (await more.count()) await more.click()
  const sum = await page.locator('.tel-went').evaluateAll((all) => all.reduce((sum, one) => sum + parseFloat(one.lastChild.textContent), 0))
  assert.ok(Math.abs(sum - 100) < 1.5, String(sum))
  await page.locator('.tel-went').nth(1).click()
  assert.equal(await chosen(page), 'take the money')
}, ROW))
test('drawing over the scale of time shows a part of it, one press all of it again', () => on(of('checkout'), DESK, async (page) => {
  const first = await part(page, 0.62, 0.95)
  assert.deepEqual(first.slice(0, 3), ['root', 'pay', 'bank'])
  await button(page, 'All of the time ×').waitFor()
  const ticks = await times(page)
  assert.ok(ticks.every((one) => one >= 0.6 && one <= 0.95), ticks.join())
  const is = await names(page)
  assert.ok(is.includes(' take the money') && !is.includes(' read the basket') && !is.includes(' ask the stock'), is.join('\n'))
  assert.ok(await button(page, 'All of the time ×').isVisible())
  await button(page, 'All of the time ×').click()
  assert.ok((await names(page)).includes(' read the basket'))
  assert.equal(await button(page, 'All of the time ×').count(), 0)
}, ROW))
test('the mouse chooses a part of the time on the waterfall as well, and its wheel makes it larger', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  const [{ x, y, width }] = await boxes(page, '.tel-row[data-key="root"] .tel-span-time')
  await page.mouse.move(x + width * 0.2, y + 10)
  await page.mouse.down()
  await page.mouse.move(x + width * 0.4, y + 60, { steps: 5 })
  await page.mouse.up()
  await button(page, 'All of the time ×').waitFor()
  const wide = async () => { const all = await times(page); return all.at(-1) - all[0] }
  const first = await wide()
  assert.ok(first > 0.1 && first <= 0.2, String(first))
  await page.mouse.move(x + width / 2, y + 10)
  await page.keyboard.down('Control')
  const before = await page.locator('.tel-ticks').textContent()
  await page.mouse.wheel(0, 240)
  await page.waitForFunction((before) => document.querySelector('.tel-ticks').textContent !== before, before)
  assert.ok((await wide()) > first * 1.5)
  for (let n = 0; n < 8; n++) await page.mouse.wheel(0, 240)
  await page.keyboard.up('Control')
  await button(page, 'All of the time ×').waitFor({ state: 'detached' })
  assert.equal(await button(page, 'All of the time ×').count(), 0)
}, ROW))
test('two fingers show a part of the time, one that goes sideways moves it, one that goes down scrolls', () => on(`is=board&${of('checkout')}`, BOARD, async (page) => {
  // A board begins with its list; the trace is opened there.
  await page.evaluate((words) => window.set(words), { trace: `checkout/${BEGAN - 1000}` })
  await page.locator(ROW).first().waitFor()
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const { x, y, width } = await page.locator('.tel-ticks').boundingBox()
  const at = (part) => x + width * part
  const ticks = () => times(page)
  await touch('touchStart', [at(0.4), y + 200], [at(0.6), y + 200])
  for (let n = 1; n <= 10; n++) await touch('touchMove', [at(0.4 - n * 0.03), y + 200], [at(0.6 + n * 0.03), y + 200])
  await touch('touchEnd')
  await button(page, 'All of the time ×').waitFor()
  const near = await ticks()
  assert.ok(near[0] >= 0.3 && near.at(-1) <= 0.7, near.join())
  await touch('touchStart', [at(0.7), y + 200])
  for (let n = 1; n <= 10; n++) await touch('touchMove', [at(0.7 - n * 0.05), y + 200 + n])
  await touch('touchEnd')
  const later = await ticks()
  assert.ok(later[0] > near[0] + 0.05, `${near.join()} then ${later.join()}`)
  await button(page, 'All of the time ×').tap()
  const top = () => page.locator('.tel-fall-list').evaluate((one) => one.scrollTop)
  await scrollRows(page, 0)
  await touch('touchStart', [at(0.5), y + 300])
  for (let n = 1; n <= 10; n++) await touch('touchMove', [at(0.5), y + 300 - n * 20])
  await touch('touchEnd')
  await page.waitForFunction(() => document.querySelector('.tel-fall-list').scrollTop > 50)
  assert.ok((await top()) > 50)
  assert.equal(await button(page, 'All of the time ×').count(), 0)
}, '.tel-part'))
test('a search finds spans by name and by attribute, and steps through them', () => on(of('checkout'), DESK, async (page) => {
  const field = page.getByRole('searchbox')
  await field.fill('5041')
  await page.locator('.tel-hit').first().waitFor()
  assert.deepEqual(await names(page), ['POST /checkout', ' ask the stock', '  look up an item'])
  assert.equal(await page.locator('.tel-trace-tools .tel-stepper > .quiet').textContent(), '1 of 1')
  await field.fill('RECEIPT')
  await page.locator('.tel-hit', { hasText: 'receipt' }).first().waitFor()
  assert.equal(await page.locator('.tel-trace-tools .tel-stepper > .quiet').textContent(), '1 of 12')
  assert.equal(await chosen(page), 'write part 0 of the receipt')
  await field.press('Enter')
  assert.equal(await chosen(page), 'write part 1 of the receipt')
  await button(page, 'The one before').click()
  await button(page, 'The one before').click()
  assert.equal(await chosen(page), 'write part 11 of the receipt')
  await field.fill('nothing has this')
  await page.locator('.tel-fall').waitFor({ state: 'hidden' })
  assert.match(await page.locator('.tel-fall-card').innerText(), /No span matches/)
  await field.fill('')
  await page.locator(ROW).first().waitFor()
  assert.ok((await page.locator('.tel-row').count()) > 5)
  assert.equal(await page.locator('.tel-hit').count(), 0)
}, ROW))
test('the failed spans alone, with what they lie in, and back to all', () => on(of('import'), DESK, async (page) => {
  await button(page, '1 of 1 failed').click()
  await button(page, '1 of 1 failed').and(page.locator('[aria-pressed=true]')).waitFor()
  assert.deepEqual(await names(page), ['nightly import', ' check it', '  rule 7'])
  assert.equal(await button(page, '1 of 1 failed').getAttribute('aria-pressed'), 'true')
  await button(page, '1 of 1 failed').click()
  await row(page, 'read the file').waitFor()
  assert.ok((await names(page)).includes(' read the file'))
}, ROW))
test('the slowest path goes down to what the whole waited for', () => on(of('checkout'), DESK, async (page) => {
  await button(page, 'More').click()
  await button(page, 'Slowest path').click()
  await button(page, 'Slowest path ×').waitFor()
  await scrollRows(page, 0)
  assert.deepEqual(await page.locator('.tel-marked .tel-span-name > .cut').allTextContents(), ['POST /checkout', 'ask the stock', 'look up an item'])
  assert.match(await page.locator('.tel-about h2').innerText(), /look up an item\s*× 60/)
  await button(page, 'Slowest path ×').click()
  assert.equal(await page.locator('.tel-marked').count(), 0)
}, ROW))
test('of a large trace only what is unfolded is asked for, and only the rows in sight are drawn', () => on(of('import', '&at=root'), DESK, async (page) => {
  await row(page, 'write the rows').waitFor()
  const asked = () => page.evaluate(() => window.once())
  assert.equal((await asked()).filter(([query]) => query === 'trace_spans').length, 0)
  assert.ok(!(await asked()).some(([query, given]) => query === 'trace_level' && given.parent === 'write'))
  assert.ok((await names(page)).includes(' write the rows'))
  await row(page, 'write the rows').locator('button.tel-node').click()
  await row(page, 'write a row').waitFor()
  assert.ok((await names(page)).includes('  write a row x12,000'))
  await row(page, 'write a row').locator('button.tel-node').click()
  await page.locator('.tel-row[aria-level="4"]').first().waitFor()
  assert.ok((await page.locator('.tel-row').count()) < 80)
  await scrollRows(page, 44 * 4000)
  assert.ok((await page.locator('.tel-row').count()) < 80)
  await scrollRows(page, 5004 * 40 - 200)
  assert.ok((await names(page)).some((one) => one.includes('The 5,000 longest of 12,000 are listed')), (await names(page)).join('\n'))
  // In a part of the time that has fewer of them all are there.
  await scrollRows(page, 0)
  const first = await part(page, 0.5, 0.55)
  assert.deepEqual(first, ['root', 'write', 'Loading'])
  await button(page, 'All of the time ×').waitFor()
  await scrollRows(page, 0)
  await row(page, 'write a row').waitFor()
  const group = (await names(page)).find((one) => one.startsWith('  write a row x'))
  const n = Number(group.split('x')[1].replace(',', ''))
  assert.ok(n > 500 && n < 700, group)
}, ROW))
test('a line of the logs leads to its span and moment, and a span to its lines', () => on(of('checkout', '&at=root'), BOARD, async (page) => {
  await page.locator('.tel-trace-log').first().waitFor()
  assert.deepEqual(await page.locator('.tel-trace-log > time').allTextContents(), ['0.020 s', '0.630 s', '0.899 s', '0.995 s'])
  await page.locator('.tel-trace-log').nth(2).click()
  await page.locator('.tel-chosen .tel-moment').waitFor({ state: 'attached' })
  assert.equal(await chosen(page), 'ask the bank')
  assert.equal(await page.locator('.tel-trace-log[aria-current] .lines').textContent(), 'The bank did not answer, so nothing was taken')
  assert.match(await page.locator('.tel-about [data-line] .tel-box').innerText(), /customer\.kind\s+guest/)
  const [line, bar] = await boxes(page, '.tel-chosen .tel-moment', '.tel-chosen .tel-span-bar')
  assert.ok(Math.abs((line.left - bar.left) / bar.width - 279 / 280) < 0.03)
  assert.equal(await page.locator('.tel-moment').count(), 1)
  await scrollRows(page, 0)
  await row(page, 'read the basket').click()
  await page.locator('.tel-of .lines').first().waitFor()
  assert.deepEqual(await page.locator('.tel-of .lines').allTextContents(), ['The basket has 60 items'])
  assert.equal(await page.locator('.tel-moment').count(), 0)
}, ROW))
test('where there is no room for the logs beside, a choice shows them', () => on(of('checkout'), DESK, async (page) => {
  await page.locator('.tel-views button').first().waitFor()
  assert.equal(await page.locator('.tel-stream').isVisible(), false)
  await button(page, 'Logs 4').click()
  assert.equal(await page.locator('.tel-trace-log:visible').count(), 4)
  assert.equal(await page.locator('.tel-about').isVisible(), false)
  // The spans stay beside them, and a line shows its own there.
  await page.locator('.tel-trace-log').first().click()
  assert.equal(await chosen(page), 'read the basket')
  await button(page, 'Span').click()
  assert.equal(await said(page), 'read the basket')
}, ROW))
test('a press copies a value', () => on(of('checkout'), DESK, async (page) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.locator('.tel-fact', { hasText: 'peer.name' }).click()
  await page.locator('.tel-copied', { hasText: 'Copied' }).waitFor()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'bank.example')
}, '.tel-fact'))
test('the keys go through the rows, unfold and fold', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await page.locator('.tel-fall-list').focus()
  const press = async (key) => (await page.keyboard.press(key), chosen(page))
  assert.equal(await press('ArrowDown'), 'read the basket')
  assert.equal(await press('ArrowUp'), 'POST /checkout')
  assert.equal(await press('ArrowLeft'), 'POST /checkout')
  assert.equal(await page.locator('.tel-row').count(), 1)
  await press('ArrowRight')
  assert.ok((await page.locator('.tel-row').count()) > 5)
  assert.equal(await press('ArrowRight'), 'read the basket')
  assert.equal(await press('ArrowLeft'), 'POST /checkout')
}, ROW))
test('back shows the list as it was left, which asked for nothing meanwhile', () => on('is=board&show=traces', BOARD, async (page) => {
  const list = page.locator('.tel-list:visible')
  await list.evaluate((one) => (one.scrollTop = 90))
  const before = await page.locator('.tel-line:visible').allTextContents()
  await page.evaluate(() => document.querySelector('.tel-line[data-trace*="import"], .tel-line[data-trace*="checkout"]').scrollIntoView({ block: 'nearest' }))
  const at = await list.evaluate((one) => one.scrollTop)
  await page.locator('.tel-line:visible').filter({ hasText: 'POST /checkout' }).first().tap()
  await page.locator(ROW).first().waitFor()
  assert.deepEqual(await page.evaluate(() => [...new Set(window.asks())].sort()), ['trace_logs', 'traces_whole'])
  assert.ok(await page.locator('.tel-under').evaluate((one) => one.inert && !one.querySelector('.tel-line').checkVisibility({ visibilityProperty: true })))
  // On a board there is no keyboard.
  assert.equal(await page.getByRole('searchbox').count(), 0)
  await button(page, '← Go back').tap()
  await list.waitFor()
  assert.deepEqual(await page.locator('.tel-line:visible').allTextContents(), before)
  assert.equal(await list.evaluate((one) => one.scrollTop), at)
  assert.deepEqual(await page.evaluate(() => window.asks().includes('traces')), true)
  assert.equal(await page.locator('.tel-trace').count(), 0)
}, '.tel-line'))
test('from one trace of the list to the next, and back to the list', () => on('is=board&show=traces', BOARD, async (page) => {
  await page.locator('.tel-line:visible').first().tap()
  await page.locator(ROW).first().waitFor()
  assert.equal(await page.locator('.tel-trace h1').textContent(), 'POST /checkout')
  assert.ok(await button(page, 'The trace before').isDisabled())
  await button(page, 'The next trace').tap()
  await page.locator(ROW).first().waitFor()
  assert.equal(await page.locator('.tel-trace h1').textContent(), 'nightly import')
  assert.match(await page.locator('.tel-foot').innerText(), /2 of 30/)
  await button(page, '← Go back').tap()
  await page.locator('.tel-line:visible').first().waitFor()
  assert.equal(await page.locator('.tel-trace').count(), 0)
}, '.tel-line'))
test('a board that is opened begins with its list, not with the trace that was left there', () => on(`is=board&show=traces&${of('checkout')}`, BOARD, async (page) => {
  assert.equal(await page.locator('.tel-trace').count(), 0)
  assert.equal(await page.evaluate(() => window.words().trace), undefined)
}, '.tel-line'))
test('spans that come later take their places', () => on(of('checkout', '&at=root'), DESK, async (page) => {
  await page.evaluate((began) => window.adds('checkout', [{ id: 'late', parent: 'root', name: 'say thank you', service: 'shop.web', began: String(BigInt(began + 990) * 1_000_000n), took: 5_000_000, status: 'STATUS_CODE_OK', message: '', attributes: {} }]), BEGAN)
  await scrollRows(page, 'end')
  await row(page, 'say thank you').waitFor()
  assert.ok((await names(page)).includes(' say thank you'))
  assert.equal(await said(page), 'POST /checkout')
}, ROW))
for (const [name, options, address] of [['a board', BOARD, 'touch=1&'], ['a phone', PHONE, '']])
  test(`on ${name} all that is tapped is a finger large`, () => on(address + of('checkout'), options, async (page) => {
    await page.locator('.tel-about .tel-section').first().waitFor()
    const small = await page.locator('.tel-row, .tel-arrow, .tel-went, .tel-fact, .tel-way-to > button, .tel-trace-log, .tel-about .tel-line, .tel-section > summary').evaluateAll((all) => all.filter((one) => one.checkVisibility()).map((one) => [one.className, Math.round(one.getBoundingClientRect().height)]).filter(([, height]) => height < 44))
    assert.deepEqual(small, [])
    // A ring is hit over more than one sees of it; where the time stands below, over the line of the name.
    for (const [width, height] of await page.locator('button.tel-node').evaluateAll((all) => all.map((one) => [one.offsetWidth, one.offsetHeight]))) assert.ok(width >= 44 && height >= (name === 'a phone' ? 36 : 44), `${width} by ${height}`)
    if (name === 'a phone') {
      const [fall, about] = await page.evaluate(() => ['.tel-fall-card', '.tel-about-card'].map((one) => document.querySelector(one).getBoundingClientRect().toJSON()))
      assert.ok(about.top >= fall.bottom, 'the details stand below the waterfall')
    }
  }, ROW))

const LINE = String(BigInt(BEGAN + 899) * 1_000_000n)
for (const [name, width] of [['wide', 888], ['narrow', 390]])
  test(`a line of a log is told whole, with its span and moment in a picture of its trace, ${name}`, () => on(`is=log&id=${LINE}/bank/shop.payments`, { viewport: { width, height: 700 } }, async (page) => {
    const text = await page.locator('main').innerText()
    for (const one of ['The bank did not answer, so nothing was taken', 'ERROR', 'customer.kind', 'guest', 'POST /checkout', '98 spans']) assert.ok(text.includes(one), `${one} in ${text}`)
    const is = await names(page)
    for (const one of [' take the money', '  ask the bank', ' ask the stock']) assert.ok(is.includes(one), `${one} in ${is.join()}`)
    assert.equal(await chosen(page), 'ask the bank')
    assert.equal(await page.locator('.tel-chosen .tel-moment').count(), 1)
    assert.deepEqual((await page.evaluate(overlap)).wrong, [])
    const [self, graph, last] = await page.evaluate(() => ['.tel-line-self', '.tel-graph', '.tel-chosen'].map((one) => document.querySelector(one).getBoundingClientRect().toJSON()))
    assert.ok(name === 'wide' ? graph.left >= self.right && Math.abs(graph.top - self.top) < 2 : graph.top >= self.bottom)
    assert.ok(last.bottom <= graph.bottom, 'the row of its span is seen')
    // Wherever one presses on the picture, it leads to the whole trace at this span and moment.
    const to = await page.evaluate(({ left, top, width, height }) => document.elementFromPoint(left + width / 2, top + Math.min(height, 300) / 2).closest('a')?.getAttribute('href'), graph)
    assert.deepEqual(Object.fromEntries(new URLSearchParams(to.split('?')[1])), { trace: `checkout/${BEGAN - 1000}`, at: 'bank', line: LINE })
  }, ROW))
test('a line that belongs to no trace has no picture', () => on('is=log&id=5//shop.stock', { viewport: { width: 888, height: 700 } }, async (page) => {
  assert.match(await page.locator('main').innerText(), /A line of no trace/)
  assert.equal(await page.locator('.tel-graph').count(), 0)
}, '.tel-line-self'))
