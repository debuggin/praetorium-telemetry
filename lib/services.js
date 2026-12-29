// Who reports: every service with how much came from it, how much of that failed, and when it was heard last.
import { bars } from './chart.js'
import { fill, glyph, h, nothing, put } from './dom.js'
import { stepFor } from './metrics.js'
import { endsOf, now } from './store.js'
import { ago, many, when } from './words.js'

/** So long after its last word a service still counts as reporting: programs usually send their metrics once a minute. */
const HEARD = 90_000

/** One entry for each service, from the rows of the three queries. */
export function servicesOf(spans, logs, metrics) {
  const all = new Map()
  const of = (name) => {
    if (!all.has(name)) all.set(name, { name, last: 0, spans: 0, failed: 0, logs: 0, errors: 0, steps: new Map() })
    return all.get(name)
  }
  for (const [rows, n, bad] of [[spans, 'spans', 'failed'], [logs, 'logs', 'errors']])
    for (const row of rows) {
      const one = of(row.service ?? '')
      one[n] += row.n
      one[bad] += row.errors
      one.last = Math.max(one.last, row.last)
      const step = one.steps.get(row.at) ?? { at: row.at, n: 0, errors: 0 }
      one.steps.set(row.at, { at: row.at, n: step.n + row.n, errors: step.errors + row.errors })
    }
  for (const row of metrics) {
    const one = of(row.service ?? '')
    one.last = Math.max(one.last, row.last)
  }
  return [...all.values()].map((one) => ({ ...one, steps: [...one.steps.values()] })).sort((a, b) => (a.name < b.name ? -1 : 1))
}

/** Asks for the services and keeps them drawn in a box, or gives them to `draw`. `chosen()` is the one that is chosen,
    `choose` takes a click. */
export function services(box, store, { time, chosen = () => '', choose, told, draw }) {
  const has = { spans: null, logs: null, metrics: null }
  let looked = null
  const ready = () => store.knows && Object.values(has).every(Boolean)
  function show() {
    if (!ready()) return
    const at = now()
    const ends = endsOf(looked, at)
    const step = stepFor(looked.span, 40)
    const all = servicesOf(has.spans, has.logs, has.metrics)
    told?.(all)
    if (draw) return draw(all.map((one) => ({ ...one, live: looked.live && at - one.last < HEARD })))
    // Fewer than there are columns share the whole width.
    box.style.setProperty('--services', all.length || 1)
    if (!all.length) return (box.is = undefined), put(box, nothing(looked.live ? `Nothing was sent in the last ${looked.says}` : 'Nothing was sent in this time'))
    fill(box, all.map((one) => ({ ...one, live: looked.live && at - one.last < HEARD, on: chosen() === one.name, slot: Math.floor(ends.to / step / 1000) })), (one) => one.name, (one) => h('button.card.tel-service.row', {
      type: 'button', 'aria-pressed': String(one.on), onclick: () => choose(one.name),
    },
      h('span.tel-name', glyph(one.live ? 'live' : 'past'), h('span.cut', one.name || 'no name'), h('time.small.quiet.push', { 'data-at': one.last }, looked.live ? ago(at - one.last) : when(one.last, at))),
      bars(one.steps, { ...ends, step, live: looked.live }),
      h('span.small', one.failed || one.errors
        ? [one.failed ? h('span.tel-bad', many(one.failed, 'failed span')) : null, one.failed && one.errors ? ', ' : null, one.errors ? h('span.tel-bad', many(one.errors, 'error log')) : null]
        : h('span.quiet', one.spans || one.logs ? 'no errors' : 'metrics only')),
    ), (one) => JSON.stringify([one.live, one.on, one.last, one.slot, one.steps, looked.word]))
  }
  const tick = setInterval(() => {
    if (!looked?.live) return
    if (draw) return show()
    for (const time of box.querySelectorAll('time')) time.textContent = ago(now() - Number(time.dataset.at))
    if ([...(box.is?.values() ?? [])].length) show()
  }, 5000)
  return {
    ask() {
      if (!store.knows) return
      looked = time()
      const { span, from, to } = looked
      const step = stepFor(span, 40)
      const of = (name, query, table, values) => {
        if (table) store.live(`services ${name}`, query, { table, span, from, to, ...values }, ({ rows }) => ((has[name] = rows), show()))
        else store.stop(`services ${name}`), (has[name] = [])
      }
      of('spans', 'spans_by_service', store.knows.traces && store.traces, { step })
      of('logs', 'logs_by_service', store.knows.logs && store.logs, { step })
      of('metrics', 'metrics_by_service', store.knows.physical, {})
      show()
    },
    show,
    /** Which metrics report, by the ids of their tables; null when that can't be told. */
    metrics: (service) => (store.knows?.physical && has.metrics ? new Set(has.metrics.filter((row) => !service || row.service === service).map((row) => row.id)) : null),
    /** How many services send a metric, by the id of its table. */
    senders: (id, service) => (has.metrics ?? []).filter((row) => row.id === id && (!service || row.service === service)).length,
    end: () => clearInterval(tick),
  }
}
