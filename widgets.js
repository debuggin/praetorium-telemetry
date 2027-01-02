// The cards for boards. One that has something to choose is empty at first and says so; what is chosen is kept with the board.
import { curve, curveHead } from './lib/curve.js'
import { fill, glyph, h, nothing, put, root, say, steady } from './lib/dom.js'
import { logKey, logRow } from './lib/lines.js'
import { runOf, valuesOf } from './lib/metrics.js'
import { services as listed } from './lib/services.js'
import { now, store, timeOf } from './lib/store.js'
import { count, large, lasts, noAnswer, when } from './lib/words.js'

/** A card is small, so its lines are as large as a finger needs them only where nothing else is there to point with. */
const FINGER = matchMedia('(pointer: coarse)').matches

/** Says over what the card shows that the store is away, or what of it has no answer. What was there stays. */
function awayOn(it, box) {
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  box.append(away)
  it.onAway((message) => ((away.hidden = !message), say(away, message)))
}

/** A list of metrics to choose one of, those that fit best first. */
function chooser(box, metrics, says, first, chosen, more) {
  const list = h('div')
  const field = h('input.field.tel-filter', { type: 'search', placeholder: 'Filter metrics by name', 'aria-label': 'Filter metrics by name', oninput: () => draw() })
  function draw() {
    const text = field.value.trim().toLowerCase()
    const all = metrics.filter((one) => !text || one.name.toLowerCase().includes(text) || one.table.includes(text)).toSorted((a, b) => first(b) - first(a))
    fill(list, all.slice(0, 200), (one) => one.table, (one) => h('button.row.tel-choose', { type: 'button', onclick: () => chosen(one) }, h('span.lines', one.name), h('span.small.quiet', one.kind)), () => '')
    if (!all.length) (list.is = undefined), put(list, h('p.quiet.tel-none', 'No metric has this in its name'))
  }
  put(box, h('p.tel-none', says), more, field, list)
  draw()
}

export function metric(element, praetorium) {
  const it = store(praetorium)
  const box = root('tel-widget', FINGER)
  element.append(box)
  const { words } = praetorium
  if (!words.metric) {
    awayOn(it, box)
    const list = h('div')
    box.append(list)
    let there = false
    it.know(({ metrics }) => {
      if (there) return
      there = true
      if (praetorium.sets === false) put(list, nothing('No metric is chosen yet. Choose one on the PC that Praetorium runs on.'))
      else chooser(list, metrics, 'Which metric?', () => 0, (one) => praetorium.set({ metric: one.table }))
    })
    return { end: () => it.end() }
  }
  box.classList.add('tel-full')
  const head = curveHead()
  const place = h('div.tel-body')
  box.append(head.row, place)
  awayOn(it, box)
  const line = curve(place, it, 'metric', { head })
  praetorium.title(words.metric)
  it.know((knows) => {
    const what = knows.metric(words.metric)
    if (!what) return put(place, nothing(`The store has no metric ${words.metric}`))
    praetorium.title([what.name, words.service].filter(Boolean).join(', '))
    line.ask(what, timeOf(words), { service: words.service, label: words.label })
  })
  return { end: () => (line.end(), it.end()) }
}

export function errors(element, praetorium) {
  const it = store(praetorium)
  const { words } = praetorium
  const time = timeOf(words, '6h')
  const box = root('tel-widget', FINGER)
  element.append(box)
  awayOn(it, box)
  const list = h('div')
  box.append(list)
  if (words.service) praetorium.title(`Latest errors, ${words.service}`)
  // The card itself is what scrolls.
  const rows = steady(list, { key: logKey, draw: (one) => logRow(praetorium, one, now()), none: () => nothing(`No errors in the last ${time.says}`) })
  const has = { logs: null, spans: null }
  function show() {
    if (!has.logs || !has.spans) return
    // A span that failed and the line that says why are one error.
    const told = new Set(has.logs.map((one) => `${one.span} ${one.body}`))
    const spans = has.spans.map((one) => ({ ...one, body: [one.name, one.message].filter(Boolean).join(': '), grade: 17, level: 'failed span', isSpan: true })).filter((one) => !told.has(`${one.span} ${one.message}`) && !has.logs.some((log) => log.trace === one.trace && log.at === one.at && log.body === one.message))
    rows.set([...has.logs, ...spans].sort((a, b) => (BigInt(a.at) < BigInt(b.at) ? 1 : -1)).slice(0, 100))
  }
  it.know((knows) => {
    const common = { span: time.span, service: words.service ?? '', limit: 100 }
    if (knows.logs) it.live('logs', 'logs', { ...common, table: it.logs, from: 0, to: 0, text: '', level: 17 }, ({ rows }) => ((has.logs = rows), show()))
    else has.logs = []
    if (knows.traces) it.live('spans', 'failed', { ...common, table: it.traces }, ({ rows }) => ((has.spans = rows), show()))
    else has.spans = []
    show()
  })
  return { end: () => it.end() }
}

export function services(element, praetorium) {
  const it = store(praetorium)
  const { words } = praetorium
  const box = root('tel-widget', FINGER)
  element.append(box)
  awayOn(it, box)
  const list = h('div.tel-services')
  box.append(list)
  const all = listed(list, it, { time: () => timeOf(words), choose: (name) => (location.hash = praetorium.page('live', { service: name })) })
  it.know(() => all.ask())
  return { end: () => (all.end(), it.end()) }
}

/** Metrics that say themselves how far something is. */
const isShare = (one) => one.kind === 'gauge' && /progress/.test(one.table) && (one.unit === '1' || one.unit === '%' || /_(ratio|percent)$/.test(one.table))
const SPAN = 86_400
const STEP = 60

/** How far long runs are: the one that is chosen, or those of the settings. */
export function progress(element, praetorium) {
  const it = store(praetorium)
  const { words, settings } = praetorium
  const box = root('tel-widget', FINGER)
  element.append(box)
  awayOn(it, box)
  const list = h('div')
  box.append(list)
  const runs = words.done ? [words] : (settings.runs ?? []).filter((one) => one?.done)
  if (words.done && words.name) praetorium.title(words.name)
  let there = false
  if (!runs.length) {
    it.know(({ metrics }) => {
      if (there) return
      there = true
      if (praetorium.sets === false) return put(list, nothing('No run is chosen yet. Choose one on the PC that Praetorium runs on.'))
      choose(metrics)
    })
    return { end: () => it.end() }
  }
  /** First what is done, then of how much. */
  function choose(metrics) {
    const done = /(completed|done|processed|finished|written|baked)/
    chooser(list, metrics.filter((one) => one.kind !== 'histogram'), 'Which metric counts what is done?', (one) => (isShare(one) ? 2 : done.test(one.table) ? 1 : 0), (chosen) => {
      if (isShare(chosen)) return praetorium.set({ done: chosen.table, of: chosen.unit === '%' ? '100' : '1' })
      const [near] = chosen.table.split(/_(?=completed|done|processed|finished|written|baked)/)
      const number = h('form.bar.tel-tools', { onsubmit: (event) => {
        event.preventDefault()
        const n = Number(number.querySelector('input').value)
        if (n > 0) praetorium.set({ done: chosen.table, of: String(n) })
      } }, h('input.field', { type: 'number', min: 1, step: 'any', placeholder: 'A fixed number', 'aria-label': 'A fixed number' }), h('button.pill', 'Use it'))
      chooser(list, metrics.filter((one) => one.kind !== 'histogram' && one !== chosen), 'Of how much? A metric that says it, or a number', (one) => (one.table.startsWith(near) ? 2 : 0) + (/(planned|total|expected|limit|size)$/.test(one.table) ? 1 : 0), (of) => praetorium.set({ done: chosen.table, of: of.table }), number)
    })
  }
  const has = runs.map(() => ({ done: null, of: null, wrong: {} }))
  function show() {
    const at = now()
    const all = runs.map((one, n) => ({ n, name: one.name || one.service || one.done, one, ...has[n], run: has[n].done && has[n].of !== null ? runOf(has[n].done, has[n].of, at, { step: STEP }) : null }))
    if (has.some((one) => !one.done && !one.missing && !one.wrong.done)) return
    fill(list, all, (one) => one.n, ({ name, one, run, missing, wrong }) => {
      const metric = it.knows.metric(one.done)
      if (!run) return h('div.tel-run', runs.length > 1 ? h('h3', name) : null, h('p.quiet', wrong.done ?? wrong.of ?? (missing ? `The store has no metric ${missing}` : 'It did not run in the last 24 hours')))
      const share = run.of === 1 || run.of === 100
      const unit = (metric.unit ?? '').replace(/[{}]/g, '')
      const what = unit && !['1', 'By', '%'].includes(unit) ? ` ${unit}s` : ''
      const ended = run.state === 'done' ? `done ${when(run.moved, at, false)}, took ${lasts(run.moved - run.began)}` : `${run.state === 'live' ? 'for' : 'stopped after'} ${lasts(run.last - run.began)}`
      return h('div.tel-run', { class: `tel-run tel-${run.state}` },
        h('div.tel-far', h('b.number', run.part === null ? large(run.done) : `${run.part === 1 ? 100 : Math.min(99.9, Math.floor(run.part * 1000) / 10)}%`),
          h('span', runs.length > 1 || (!words.name && one.service) ? h('span', name) : null, h('span.quiet', run.part === null ? `${what.trim() || 'done'}, of how many is not told` : share ? '' : `${count(run.done)} of ${count(run.of)}${what}`))),
        run.part === null ? null : h('div.tel-way', { role: 'progressbar', 'aria-valuenow': String(Math.round(run.part * 100)), 'aria-label': name }, h('i', { style: `width:${(run.part * 100).toFixed(2)}%` })),
        h('p.tel-facts.small.quiet', glyph(run.state === 'live' ? 'live' : 'past'), h('span', ended), h('span', `began ${when(run.began, at, false)}`),
          run.state === 'live' && run.speed && !share ? h('span', `${large(run.speed >= 1 ? run.speed : run.speed * 60)}${what} a ${run.speed >= 1 ? 'second' : 'minute'}`) : null,
          run.state === 'live' && run.last - run.moved > 120_000 ? h('span.tel-left', `unchanged for ${lasts(run.last - run.moved)}`) : null,
          run.left !== null ? h('span.tel-left', `about ${lasts(run.left)} left`) : null))
    }, (one) => JSON.stringify([one.run, one.missing, one.wrong, Math.floor(at / 60_000)]))
  }
  it.know((knows) => {
    runs.forEach((one, n) => {
      const ask = (part, name) => {
        const number = Number(name)
        if (name === undefined || name === '') return void (has[n][part] = [])
        if (number > 0) return void (has[n][part] = number)
        const metric = knows.metric(name)
        if (!metric) return void (part === 'done' ? (has[n].missing = name) : (has[n].of = []))
        has[n].missing = undefined
        it.live(`${part} ${n}`, 'metric', valuesOf({ ...metric, instance: null }, { service: one.service ?? '', span: SPAN, step: STEP, limit: 20_000 }), ({ rows }) => ((has[n][part] = rows), delete has[n].wrong[part], show()),
          (message, gone) => gone || ((has[n][part] = null), (has[n].wrong[part] = noAnswer(metric.name, message)), show()))
      }
      ask('done', one.done)
      ask('of', one.of === undefined ? undefined : String(one.of))
    })
    show()
  })
  const tick = setInterval(() => it.knows && show(), 5000)
  return { end: () => (clearInterval(tick), it.end()) }
}
