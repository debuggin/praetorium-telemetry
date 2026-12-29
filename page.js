// The page: who reports, and below it the metrics, traces and logs of the time, service and text one asks for.
import { rowsOf } from './lib/chart.js'
import { curve } from './lib/curve.js'
import { choice, fill, h, nothing, put, say, steady } from './lib/dom.js'
import { logKey, logRow, traceRow } from './lib/lines.js'
import { groupsOf } from './lib/metrics.js'
import { services } from './lib/services.js'
import { between, DAY, now, store, timeOf, TIMES } from './lib/store.js'
import { count } from './lib/words.js'

const ERRORS = 17
/** What most want to see of a program first, where nobody has said which metrics stand on top. */
const USUAL = [/cpu.*utili[sz]ation/, /memory.(usage|used|working_set|rss)/, /(request|server).*duration/, /(io|network|disk).*(read|receive|transmit|write|io$)/, /progress/, /cpu/]
/** The place of a metric among them; the last is for all others. */
const usual = (one) => {
  const at = USUAL.findIndex((form) => form.test(one.name))
  return at < 0 || /peak|limit|_to_/.test(one.name) ? USUAL.length : at
}

export function live(element, praetorium) {
  const it = store(praetorium)
  let limits = { traces: 100, logs: 200, metrics: 24 }
  let looked = ''
  const words = () => praetorium.words
  const word = (name) => words()[name] ?? ''
  const set = (some, step = true) => praetorium.set(some, { step })
  const pick = (from, to) => set({ from: String(from), to: String(to) })

  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const times = h('div')
  const errors = h('div')
  const service = h('div')
  let typing = 0
  const text = h('input.field.tel-filter', { type: 'search', placeholder: 'Filter by text or trace id', 'aria-label': 'Filter metrics, traces and logs by text', value: word('text'), oninput: () => {
    clearTimeout(typing)
    typing = setTimeout(() => set({ text: text.value.trim() }, false), 300)
  } })
  const who = h('div.tel-services')
  const metrics = h('div.tel-metrics')
  const allMetrics = h('div.push')
  const metricsCount = h('span.quiet.small')
  const more = h('button.pill.tight', { type: 'button', onclick: () => ((limits.metrics += 24), drawMetrics()) }, 'Show more')
  const traceBox = h('div.scroll.tel-list')
  const logBox = h('div.scroll.tel-list')
  const older = (what, step) => h('button.pill.tight.tel-older', { type: 'button', hidden: true, onclick: () => ((limits[what] += step), ask()) }, 'Show older')
  const [olderTraces, olderLogs] = [older('traces', 200), older('logs', 400)]
  const tracesCard = h('section.card.tel-card', h('header', h('h2', 'Traces')), traceBox)
  const logsCard = h('section.card.tel-card', h('header', h('h2', 'Logs')), logBox)
  const page = h('div.tel.tel-page.scroll', { 'data-moves': '' },
    h('div.bar.tel-bar', times, errors, service, text), away,
    who,
    h('header.bar.tel-head', h('h2', 'Metrics'), metricsCount, allMetrics), metrics, more,
    h('div.tel-two', tracesCard, logsCard))
  element.append(page)

  const traces = steady(traceBox, { key: (one) => one.id, draw: (one) => traceRow(praetorium, one, now()), looks: (one) => JSON.stringify(one) + (one.name === null && Math.floor(now() / 60_000)), none: () => empty('traces') })
  const logs = steady(logBox, { key: logKey, draw: (one) => logRow(praetorium, one, now()), none: () => empty('logs') })
  traceBox.append(olderTraces)
  logBox.append(olderLogs)
  praetorium.keep('page', page)
  praetorium.keep('traces', traceBox)
  praetorium.keep('logs', logBox)
  const empty = (what) => nothing(`No ${what} ${word('text') || word('service') || word('level') ? 'match these filters' : 'in this time'}`)

  const reports = services(who, it, {
    time: () => timeOf(words()),
    chosen: () => word('service'),
    choose: (name) => set({ service: name === word('service') ? '' : name }),
    told: () => drawMetrics(),
  })

  function drawBar() {
    const time = timeOf(words())
    put(times, choice('Time', TIMES.map(([value, says]) => [value, says]), time.word, (value) => set({ last: value === '1h' ? '' : value, from: '', to: '' })),
      time.live ? null : h('button.pill.tight.on', { type: 'button', 'data-tip': 'Back to now', onclick: () => set({ from: '', to: '' }) }, between(time.from, time.to, now()), ' ×'))
    put(errors, choice('Level', [['', 'All'], ['warn', 'Warnings'], ['error', 'Errors']], word('level'), (value) => set({ level: value })))
    put(service, word('service') ? h('button.pill.tight.on', { type: 'button', 'data-tip': 'All services', onclick: () => set({ service: '' }) }, word('service'), ' ×') : null)
    if (document.activeElement !== text) text.value = word('text')
  }

  // Metrics: a card for each that is seen, asked for only while it is.
  const cards = new Map()
  const seen = new IntersectionObserver((all) => {
    for (const { target, isIntersecting } of all) {
      const card = cards.get(target.dataset.table)
      if (!card) continue
      card.seen = isIntersecting
      askCard(card)
    }
  }, { root: page, rootMargin: '200px' })
  function askCard(card) {
    if (card.seen) card.curve.ask(card.metric, timeOf(words()), { service: word('service') })
    else it.stop(`metric ${card.metric.table}`)
  }
  const top = (praetorium.settings.top ?? []).map(String)
  function wanted() {
    const { metrics } = it.knows
    const reporting = reports.metrics(word('service'))
    if (it.knows.physical && !reporting) return null
    const here = metrics.filter((one) => !reporting || reporting.has(one.id))
    const text = word('text').toLowerCase()
    const named = text ? here.filter((one) => one.name.toLowerCase().includes(text) || one.table.includes(text)) : here
    const place = (one) => {
      const at = top.findIndex((name) => name === one.name || name === one.table)
      return at < 0 ? top.length + usual(one) : at
    }
    const isTop = (one) => place(one) < top.length
    const groups = (word('metrics') === 'all' || text) && groupsOf(named.filter((one) => !isTop(one)))
    if (groups) {
      const first = named.filter(isTop).sort((a, b) => place(a) - place(b))
      if (first.length) groups.unshift({ name: 'On top', metrics: first })
      const all = groups.flatMap((group) => group.metrics)
      const shown = new Set(all.slice(0, limits.metrics))
      // The name of a group stands before its first card.
      return { all, shown: groups.flatMap(({ name, metrics }) => (shown.has(metrics[0]) ? [{ group: name, n: metrics.length }, ...metrics.filter((one) => shown.has(one))] : [])), open: true, more: all.length > shown.size }
    }
    // The first of each kind stand before the second of any, so that the few on top differ.
    const kinds = new Map()
    const turn = new Map()
    for (const one of named) {
      const kind = usual(one)
      turn.set(one, kinds.get(kind) ?? 0)
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
    }
    const rank = (one) => (isTop(one) ? place(one) - 1e6 : usual(one) === USUAL.length ? 1e6 : turn.get(one) * 100 + usual(one))
    const all = named.toSorted((a, b) => rank(a) - rank(b))
    // Four at least, and as many as fill their rows.
    const shown = all.slice(0, Math.ceil(Math.max(4, all.filter(isTop).length) / columns) * columns)
    return { all, shown, open: false, more: all.length > shown.length }
  }
  let columns = 4
  const wide = new ResizeObserver(() => {
    const n = getComputedStyle(metrics).gridTemplateColumns.split(' ').length
    if (n !== columns) (columns = n), drawMetrics()
  })
  wide.observe(metrics)
  function drawMetrics() {
    if (!it.knows) return
    const want = wanted()
    if (!want) return
    const { all, shown, open, more: further } = want
    const text = word('text')
    say(metricsCount, text ? `${count(all.length)} with “${text}” in the name` : '')
    put(allMetrics, text || (!open && !further) ? null : h('button.pill.tight', { type: 'button', 'aria-pressed': String(open), onclick: () => set({ metrics: open ? '' : 'all' }) }, open ? 'Fewer' : `All ${count(all.length)}`))
    more.hidden = !open || !further
    const keep = new Set(shown.map((one) => one.table))
    for (const [table, card] of cards) if (!keep.has(table)) (seen.unobserve(card.element), card.curve.end(), cards.delete(table))
    if (!all.length) return (metrics.is = undefined), put(metrics, h('p.quiet.tel-none', it.knows.metrics.length ? (text ? 'No metric that reports has this in its name' : 'No metric was sent in this time') : 'This store has no metrics yet'))
    fill(metrics, shown, (one) => (one.group ? `group ${one.group}` : one.table), (metric) => {
      if (metric.group) return h('h3.tel-group', metric.group, h('span.quiet.small', count(metric.n)))
      const about = h('span.quiet.small.push')
      const name = praetorium.link(praetorium.own('metric', ''), '')
      name.className = ''
      name.replaceChildren(h('span.cut', metric.name))
      const body = h('div.tel-body')
      const element = h('section.card.tel-metric', { 'data-table': metric.table }, h('header', name, about), body)
      const card = { metric, element, name, seen: false, curve: curve(body, it, `metric ${metric.table}`, { head: { about }, pick }) }
      cards.set(metric.table, card)
      leads(card)
      seen.observe(element)
      return element
    }, (one) => (one.group ? String(one.n) : ''))
    // The rows its lines will need are kept free from the start, so that nothing moves when they come.
    for (const { element, metric } of cards.values()) element.style.setProperty('--lines', rowsOf(Math.max(1, reports.senders(metric.id, word('service'))) * (metric.kind === 'histogram' ? 2 : 1)))
  }
  /** The details of a metric show the same time and service as the page. */
  function leads(card) {
    const { last = '', from = '', to = '' } = words()
    const thing = praetorium.own('metric', [card.metric.table, word('service'), from && to ? `${from}-${to}` : last].join('/').replace(/\/+$/, ''))
    const link = praetorium.link(thing, '')
    for (const name of ['href', 'data-in']) if (link.hasAttribute(name)) card.name.setAttribute(name, link.getAttribute(name))
  }

  let opened = []
  let whole = new Map()
  function drawTraces(fresh) {
    traces.set(opened.map((one) => whole.get(one.id) ?? one), fresh)
    olderTraces.hidden = opened.length < limits.traces
  }
  function ask(fresh = false) {
    if (!it.knows) return
    const time = timeOf(words())
    const { span, from, to } = time
    const common = { span, from, to, service: word('service'), text: word('text') }
    reports.ask()
    for (const card of cards.values()) leads(card), askCard(card)
    drawMetrics()
    if (it.knows.traces) {
      let first = fresh
      it.live('traces', 'traces', { ...common, table: it.traces, errors: word('level') === 'error' ? 1 : 0, limit: limits.traces }, ({ rows }) => {
        opened = rows
        // One whose first span is not among them began before this time, or still runs. The day is enough for where to look.
        const open = rows.filter((one) => one.name === null).map((one) => one.id).sort().slice(0, 100)
        const since = Math.floor(((time.live ? now() - span * 1000 : from) - 2 * DAY) / DAY) * DAY
        if (open.length) it.live('whole', 'traces_whole', { table: it.traces, ids: open, since }, ({ rows }) => ((whole = new Map(rows.map((one) => [one.id, one]))), drawTraces()))
        else it.stop('whole')
        drawTraces(first)
        first = false
      })
    } else traces.set([], true)
    if (it.knows.logs) {
      let first = fresh
      it.live('logs', 'logs', { ...common, table: it.logs, level: word('level') === 'error' ? ERRORS : word('level') === 'warn' ? 13 : 0, limit: limits.logs }, ({ rows }) => {
        logs.set(rows, first)
        first = false
        olderLogs.hidden = rows.length < limits.logs
      })
    } else logs.set([], true)
  }
  const asked = () => JSON.stringify(['last', 'from', 'to', 'service', 'text', 'level', 'metrics'].map(word))
  let nowhere = null
  it.onAway((message) => {
    away.hidden = !message
    put(away, message ? ['The store does not answer, so nothing new comes in. The page goes on by itself when it is back. ', h('span.quiet.small', message)] : null)
    page.classList.toggle('tel-off', !!message)
    nowhere?.remove()
    nowhere = null
    if (message && !it.knows) page.append((nowhere = nothing('Nothing to show until the store answers', true)))
  })
  drawBar()
  looked = asked()
  let began = false
  it.know(() => {
    nowhere?.remove()
    ask(!began)
    began = true
  })
  return {
    change() {
      drawBar()
      if (looked === asked()) return
      looked = asked()
      limits = { traces: 100, logs: 200, metrics: 24 }
      ask(true)
      reports.show()
    },
    end() {
      clearTimeout(typing)
      seen.disconnect()
      wide.disconnect()
      for (const card of cards.values()) card.curve.end()
      reports.end()
      it.end()
    },
  }
}
