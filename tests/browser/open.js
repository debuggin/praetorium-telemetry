// Opens a place of the plugin in a real browser, with the invented shop as its store.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { after, before } from 'node:test'
import { chromium } from 'playwright-core'
import { sent } from '../histogram.js'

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
export async function on(address, options, look, there = '.tel-chart svg') {
  const context = await browser.newContext(options)
  const wrong = []
  try {
    const page = await context.newPage()
    if (address.includes('histogram=')) await page.addInitScript((rows) => { window.histogram = rows },
      [false, true].map((delta) => ({ '': sent(delta), 'shop.web': sent(delta, 'shop.web') })))
    page.on('pageerror', (e) => wrong.push(e.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/tests/browser/page.html?${address}`)
    await page.locator(there).first().waitFor()
    await page.waitForTimeout(300)
    await look(page)
    assert.deepEqual(wrong, [])
  } finally {
    await context.close()
  }
}
