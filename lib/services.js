// Who reports: every service with how much came from it, how much of that failed, and when it was heard last.
import { hours } from './chart.js'
import { fill, glyph, h, nothing, put } from './dom.js'
import { stepFor } from './metrics.js'
import { endsOf, now } from './store.js'
import { ago, count, when } from './words.js'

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

/** A common scale for the area of a dot, from a visible point to half a row. */
export const dotSize = (n, peak) => 4 + 16 * Math.sqrt(n / peak)

/** Asks for the services and draws the timeline. `chosen()` is the one that is chosen,
    `choose` takes a click. `reporting` is called when it is known which metrics report: they wait for nothing else. */
export function services(box, store, { time, chosen = () => '', choose, told, reporting }) {
  const has = { spans: null, logs: null, metrics: null }
  let looked = null
  /** Which of them are of the time that is looked at now; until its own come, those of the time before stand there. */
  const fresh = new Set()
  const axis = h('span.tel-dots')
  const head = h('div.tel-service.tel-labels.small.quiet', h('span', 'Service'), axis, h('span', 'Spans'), h('span', 'Log lines'), h('span', 'Errors'), h('span', 'Last heard'))
  let label
  const size = new ResizeObserver(() => label?.())
  size.observe(axis)
  const ready = () => store.knows && Object.values(has).every(Boolean)
  function show() {
    if (!ready()) return put(box, h('p.quiet.tel-none', 'Waiting for the store to say which services report'))
    const at = now()
    const ends = endsOf(looked, at)
    const step = stepFor(looked.span, 40)
    const all = servicesOf(has.spans, has.logs, has.metrics)
    told?.(all.map((one) => ({ ...one, live: looked.live && at - one.last < HEARD })), fresh.has('spans'))
    const name = chosen()
    const rows = name ? all.filter((one) => one.name === name) : all
    if (!rows.length) return (box.is = undefined), put(box, nothing(name ? 'Nothing from this service in this time' : looked.live ? `Nothing was sent in the last ${looked.says}` : 'Nothing was sent in this time'))
    const peak = Math.max(1, ...all.flatMap((one) => one.steps.map(({ n }) => n)))
    const position = (time) => `${100 * (time - ends.from) / (ends.to - ends.from)}%`
    label = () => put(axis, hours(ends.from, ends.to, axis.clientWidth / 72).map(({ at, says }) => h('span', { style: `left:${position(at)}` }, says)))
    label()
    fill(box, [null, ...rows], (one) => one?.name ?? null, (one) => {
      if (!one) return head
      const bad = one.failed + one.errors
      const dots = one.steps.map((part) => {
        const size = dotSize(part.n, peak)
        const left = position(Math.max(ends.from, Math.min(ends.to, part.at + step * 500)))
        return h('i', { class: part.errors ? 'tel-bad' : '', style: `left:${left};width:${size}px;height:${size}px`,
          'data-tip': `${when(part.at, at)} · ${count(part.n)} spans and log lines · ${count(part.errors)} errors` })
      })
      return h(name || !one.name ? 'div.tel-service' : 'button.tel-service.row', name || !one.name ? {} : {
        type: 'button', onclick: () => choose(one.name),
      }, h('span.tel-name', glyph(looked.live && at - one.last < HEARD ? 'live' : 'past'), h('span.cut', one.name || 'no name')),
      h('span.tel-dots', dots), h('span', count(one.spans)), h('span', count(one.logs)), h('span', count(bad)),
      h('time.small.quiet', looked.live ? ago(at - one.last) : when(one.last, at)))
    }, (one) => one && JSON.stringify([one, name, peak, ends.from, ends.to]))
  }
  const tick = setInterval(() => { if (looked?.live) show() }, 5000)
  return {
    ask() {
      if (!store.knows) return
      const was = looked
      looked = time()
      if (['span', 'from', 'to'].some((one) => was?.[one] !== looked[one])) fresh.clear()
      const { span, from, to } = looked
      const step = stepFor(span, 40)
      const of = (name, query, table, values) => {
        if (table) store.live(`services ${name}`, query, { table, span, from, to, ...values }, ({ rows }) => ((has[name] = rows), fresh.add(name), name === 'metrics' && reporting?.(), show()))
        else store.stop(`services ${name}`), (has[name] = []), fresh.add(name)
      }
      of('spans', 'spans_by_service', store.knows.traces && store.traces, { step })
      of('logs', 'logs_by_service', store.knows.logs && store.logs, { step })
      of('metrics', 'metrics_by_service', store.knows.physical, {})
      show()
    },
    /** Which metrics report, by the ids of their tables; null when that can't be told. */
    metrics: (service) => (store.knows?.physical && has.metrics ? new Set(has.metrics.filter((row) => !service || row.service === service).map((row) => row.id)) : null),
    /** How many services send a metric, by the id of its table. */
    senders: (id, service) => (has.metrics ?? []).filter((row) => row.id === id && (!service || row.service === service)).length,
    end: () => (size.disconnect(), clearInterval(tick)),
  }
}
