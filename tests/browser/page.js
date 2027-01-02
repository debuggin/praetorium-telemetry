// Stands in for Praetorium in the browser: its classes as docs/writing-plugins.md has them, and an invented shop as the store.
import { answers as called, CALLS } from './calls.js'
import { answers as traced, TRACES } from './traces.js'
import { boards, details, pages, widgets } from '../../plugin.js'

const HOUR = 3_600_000
const END = Date.now()
const ALL = ['shop.web', 'shop.checkout', 'shop.stock', 'shop.payments', 'shop.mail', 'shop.search_suggestions', 'nightly.import', 'nightly.catalogue_thumbnails']
/** Name, unit, kind, and how many of the services send it. */
const { lines, services, writers, unnamed, refused, entries, named, held, ahead, ...words } = Object.fromEntries(new URLSearchParams(location.search))
/** With `lines` every metric has so many. */
const SENDERS = lines && [...ALL, 'shop.returns', 'shop.vouchers', 'shop.newsletter', 'shop.reviews'].slice(0, Number(lines))
/** With `services` only so many report. */
const SERVICES = ALL.slice(0, Number(services) || ALL.length)
const METRICS = [
  ...['kernel_cores|{core}', 'kernel_utilization|1', 'total_cores|{core}', 'user_cores|{core}', 'utilization|1'].map((one) => [`process.cpu.${one}`, 'gauge', 8]),
  ...['read_bytes|By', 'read_ops|{op}', 'write_bytes|By', 'write_ops|{op}'].map((one) => [`process.io.${one}`, 'counter', 5]),
  ...['limit|By', 'peak_working_set|By', 'working_set|By', 'working_set_to_commit_ratio|1'].map((one) => [`process.memory.${one}`, 'gauge', 6]),
  ['process.open_handles|{handle}', 'gauge', 8], ['process.thread.count|{thread}', 'gauge', 8],
  ...Array.from({ length: 14 }, (_, n) => [`shop.orders.${'abcdefghijklmn'[n]}_waiting_for_a_very_long_time_per_sec|{order}/s`, 'gauge', 1 + (n % 3)]),
  ['nightly.rows.progress_ratio|1', 'gauge', 1], ['nightly.rows.written|{row}', 'counter', 1], ['system.cpu.utilization|1', 'gauge', 8],
].map(([one, kind, senders], id) => {
  const [name, unit] = one.split('|')
  return { name, unit, kind, id: id + 1, table: name.replaceAll('.', '_'), senders: SENDERS || (services ? SERVICES : ALL.slice(8 - senders)) }
})
// With `unnamed` a program sends a metric without saying who it is, so its table has no column for a service.
if (unnamed) METRICS.push({ name: 'vram', unit: 'By', kind: 'gauge', id: 98, table: 'vram', senders: [null] })
/** Why a question gets no answer, in Praetorium's words: with `refused` the store refuses that query, or the query for that metric. */
let gone = false
window.goes = (now) => ((gone = now), asked.forEach((again) => again()))
window.refuses = (now) => ((refuses = now), asked.forEach((again) => again()))
let refuses = refused
function wrongWith(query, { metric, service_column, label, instance } = {}) {
  if (gone) return 'store does not answer at http://127.0.0.1:4000/v1/sql?db=public: connection refused'
  if (refuses && [query, metric].includes(refuses)) return 'store: Table is locked'
  // A time is no text: GreptimeDB refuses to compare them.
  if (metric && [service_column, label, instance].includes('greptime_timestamp')) return 'store: Failed to parse a string into Timestamp, raw string: '
  return ''
}
/** Changes what the store answers: every value is so many times as large. */
let times = 1
const asked = new Set()
/** What is not answered yet: the query `held`, or with `*` all of them, as while nobody sees the page. */
let holds = held ?? ''
const kept = new Set()
const isHeld = (query) => holds === '*' || holds === query
window.lets = () => ((holds = ''), asked.forEach((again) => again()), kept.forEach((go) => go()))
/** Which queries go on now. */
window.asks = () => [...asked].map((again) => again.query)
/** What was asked once, with its values. */
const once = []
window.once = () => once
/** Further spans of a trace come in. */
window.adds = (id, spans) => (TRACES[id].push(...spans.map((one) => ({ ...one, began: BigInt(one.began) }))), asked.forEach((again) => again()))
window.set = (some) => praetorium.set(some)
window.words = () => ({ ...words })
window.grow = (by) => ((times = by), asked.forEach((again) => again()))

const wave = (n, at) => 0.5 + 0.4 * Math.sin(at / 400_000 + n) + 0.05 * Math.sin(at / 60_000 + 3 * n)
function values(metric, { service, span }) {
  const step = 30_000
  return metric.senders.flatMap((name, n) => {
    if (service && name !== service) return []
    const all = []
    let sum = 0
    // Some run the whole time, some for a while, and some have stopped long ago.
    for (let at = Math.floor((END - span * 1000) / step) * step; at <= END; at += step) {
      const part = (END - at) / HOUR
      if ((n % 3 === 1 && part < 0.4) || (n % 3 === 2 && part > 0.2 && part < 0.6)) continue
      const size = (metric.unit === 'By' ? 3e9 : metric.unit === '1' ? 1 / times : 40) * times
      const value = metric.kind === 'counter' ? (sum += size * wave(n, at)) : size * wave(n, at)
      all.push({ at, service: name ?? '', label: name ?? '', instance: name ?? '', mean: value, most: value, total: value, first: at, last: at })
    }
    return all
  })
}
const semantic = (one) => `greptime.semantic.metric.original_name=${one.name} greptime.semantic.metric.unit=${one.unit} greptime.semantic.metric.type=${one.kind} on_physical_table=under`
// Each writer has an independent history. Only the first sends errors, the second warnings.
const writersOf = Array.from({ length: Number(writers ?? 3) }, (_, n) => ALL[n] ?? `shop.worker.${n}`)
const logs = writersOf.flatMap((service, n) => Array.from({ length: Number(entries ?? 30) }, (_, i) => ({
  service, at: String(BigInt(END - 1000 - i * 9000 - n) * 1_000_000n), grade: i === 0 && n < 2 ? 17 - 4 * n : 9,
  body: `item ${n}.${i}`, span: '', trace: '',
})))
logs.push({ service: 'yesterday', at: String(BigInt(END - 24 * HOUR) * 1_000_000n), grade: 9, body: 'an older entry' })
function matching({ service, services, span, level, text, from, to }) {
  return logs.filter((one) => (!service || one.service === service) && (!services || services.includes(one.service)) &&
    one.grade >= level && one.body.includes(text) && BigInt(one.at) > BigInt(from || END - span * 1000) * 1_000_000n && BigInt(one.at) <= BigInt(to || END) * 1_000_000n)
    .sort((a, b) => Number(BigInt(b.at) - BigInt(a.at)))
}
const byService = (given) => Map.groupBy(matching(given), (one) => one.service)
window.writeLog = (service) => {
  logs.push({ service, at: String(BigInt(END - 1) * 1_000_000n + BigInt(logs.length)), grade: 17, body: 'new entry' })
  asked.forEach((again) => again())
}
/** Calls come in: more of those there were, or the first from one service to another. */
window.calls = (caller, called, n, failed = 0) => {
  const is = CALLS.find((one) => one.caller === caller && one.called === called)
  is ? Object.assign(is, { n, failed }) : CALLS.push({ ...CALLS[0], caller, called, n, failed })
  asked.forEach((again) => again())
}
window.reads = () => [...asked].filter((one) => one.query === 'log_panels').map((one) => one.given)
const answers = {
  ...traced,
  ...called,
  // With `ahead` the store's clock is so many milliseconds ahead of the browser's.
  clock: () => [{ now: Date.now() + Number(ahead ?? 0) }],
  tables: () => [...METRICS.map((one) => ({ table_name: one.table, table_id: one.id, create_options: semantic(one) })), { table_name: 'opentelemetry_traces' }, { table_name: 'opentelemetry_logs' }, { table_name: 'under', table_id: 0, create_options: 'physical_metric_table=true' }],
  labels: () => [...METRICS, { table: 'under' }].flatMap(({ table, senders }) => [...(senders?.[0] === null ? [] : ['service_name']), 'greptime_value'].map((column_name) => ({ table_name: table, column_name }))),
  metrics_by_service: () => METRICS.flatMap((one) => one.senders.map((service) => ({ service, id: one.id, last: END }))),
  // One sent nothing for a day.
  spans_by_service: ({ span }) => [...SERVICES, ...(span > 86_400 ? ['shop.archive'] : [])].map((service, n) => ({ service, at: END - 90_000, n: n ? 9 : 3000, errors: n % 3, last: END - n * 60_000 })),
  logs_by_service: () => [],
  metric: (given) => values(METRICS.find((one) => one.table === given.metric), given),
  traces: ({ limit }) => Array.from({ length: Math.min(limit, Number(entries ?? 30)) }, (_, n) => ({ id: ['checkout', 'import', 'one'][n] ?? `trace${n}`, began: String(BigInt(END - n * 9000) * 1_000_000n), ended: String(BigInt(END - n * 8000) * 1_000_000n), spans: 3 + n, errors: n % 4 ? 0 : 2, name: 'POST /checkout', service: 'shop.web' })),
  log_counts: (given) => [...byService(given)].sort(([a], [b]) => a.localeCompare(b)).map(([service, rows]) => ({ service, n: rows.length, errors: rows.filter((one) => one.grade >= 17).length })),
  log_panels: (given) => [...byService(given).values()].flatMap((rows) => rows.slice(0, given.lines)).slice(0, given.limit),
  logs: (given) => matching(given).slice(0, given.limit),
}

// With `named` the spans name what they call.
if (named) answers.trace_columns = () => ['db.system.name', 'server.address', 'server.port'].map((name) => ({ name: `span_attributes.${name}` }))
if (window.histogram) {
  const table = 'duration_bucket'
  const senders = ['shop.web', 'shop.stock']
  METRICS.unshift({ table, id: 99, name: 'duration', unit: 'ms', kind: 'histogram', senders })
  const tables = answers.tables()
  tables[0].create_options += ` greptime.semantic.metric.temporality=${words.histogram}`
  answers.tables = () => [...tables, { table_name: 'duration_sum' }, { table_name: 'duration_count' }]
  answers.histogram = ({ service, delta }) => window.histogram[delta][service]
}

let shown
const praetorium = {
  words, id: words.id, settings: { top: words.top ? words.top.split(',') : [], runs: words.runs ? words.runs.split(',').map((done) => ({ done, of: 1e9 })) : [], traces: 'opentelemetry_traces', logs: 'opentelemetry_logs' }, theme: 'dark', touch: words.is === 'board' || !!words.touch || matchMedia('(pointer: coarse)').matches, pins: true, sets: true,
  live(query, given, show, wrong) {
    let was = ''
    const again = () => isHeld(query) || (window.slow === query ? setTimeout : queueMicrotask)(() => {
      if (!asked.has(again)) return
      const is = wrongWith(query, given)
      if (!is) show({ rows: answers[query]?.(given) ?? [] })
      // The same fault is told once.
      else if (is !== was) wrong(is)
      was = is
    }, 150)
    again.query = query
    again.given = given
    asked.add(again), again()
    return () => asked.delete(again)
  },
  async ask(query, given) {
    once.push([query, given])
    if (isHeld(query)) await new Promise((go) => kept.add(go))
    const wrong = wrongWith(query, given)
    if (wrong) throw new Error(wrong)
    return { rows: answers[query](given) }
  },
  set(some) {
    for (const [name, value] of Object.entries(some)) value ? (words[name] = value) : delete words[name]
    shown?.change?.()
  },
  own: (name, id) => `${name}/${id}`,
  href: (thing) => `#${thing}`,
  page: (name, words) => `#${name}?${new URLSearchParams(words)}`,
  phone: false,
  link(thing, ...inside) {
    const link = Object.assign(document.createElement('a'), { className: 'row who', href: `#${thing}` })
    link.append(...inside)
    return link
  },
  title() {}, keep() {}, pin() {},
}
const { is = 'page' } = words
shown = (is === 'page' ? pages.live : is === 'board' ? boards.live : is === 'details' ? details.metric : is === 'log' ? details.log : widgets[is])(document.querySelector('main'), praetorium)
