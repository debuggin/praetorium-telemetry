// Run in a fresh folder with only the unpacked release, Praetorium and the browser test tools.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { chromium } from 'playwright-core'

test('Praetorium opens the installed Telemetry page', async (t) => {
  const [, , program, archive] = process.argv
  // An empty GreptimeDB has a clock, but no tables or columns.
  const store = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const clock = new URLSearchParams(body).get('sql').includes('AS now')
    const schema = { column_schemas: clock ? [{ name: 'now', data_type: 'Int64' }] : [] }
    const records = { schema, rows: clock ? [[Date.now()]] : [] }
    response.end(JSON.stringify({ output: [{ records }], execution_time_ms: 1 }))
  }).listen(0, '127.0.0.1')
  await once(store, 'listening')
  t.after(() => { store.close() })
  await writeFile('data/settings.toml', `find = false
[plugins.telemetry.sources.store]
url = "http://127.0.0.1:${store.address().port}/v1/sql?db=public"
`)

  const env = { ...process.env, HOME: resolve('home'), USERPROFILE: resolve('home'), PRAETORIUM_DATA: resolve('data'), PRAETORIUM_PORT: '0' }
  const server = spawn(program, [], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(() => { execFileSync(program, ['stop'], { env, windowsHide: true, stdio: 'inherit' }) })
  const lines = createInterface({ input: server.stdout })
  const { value } = await lines[Symbol.asyncIterator]().next()
  const address = /^Praetorium is at (http:\/\/127\.0\.0\.1:\d+)/.exec(value)?.[1]
  assert.ok(address, 'Praetorium did not give a local address')

  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
  })
  await page.goto(`${address}/#/plugin/telemetry/live`)
  await page.getByText('This store has no metrics yet', { exact: true }).waitFor()
  const version = await page.evaluate(async () => (await import('/plugins/telemetry/plugin.js')).version)
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  assert.equal(archive, `praetorium-telemetry-${version}.zip`)
  assert.deepEqual(errors, [])
  console.log(`Telemetry ${version} opened in Chrome with no errors`)
})
