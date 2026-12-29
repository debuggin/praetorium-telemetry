// A metric at the side: its curve in full, cut by service or label, and the ways to a board.
import { curve, curveHead } from './lib/curve.js'
import { choice, fill, h, nothing, put, say } from './lib/dom.js'
import { valueOf } from './lib/metrics.js'
import { between, now, store, timeOf, TIMES } from './lib/store.js'
import { count, when } from './lib/words.js'

const KINDS = { gauge: 'a value, shown as its mean', counter: 'a count, shown as how much in a second', histogram: 'many measurements, shown as their middle (p50) and slow end (p95)' }

export function metric(element, praetorium) {
  const [table, service = '', time = ''] = praetorium.id.split('/')
  const [from, to] = time.includes('-') ? time.split('-') : []
  let what = null
  const is = { service, label: '', last: from ? '' : time, from, to }
  praetorium.keep('chosen', { save: () => ({ ...is }), load: (was) => was && (Object.assign(is, was), what && show()) })
  const it = store(praetorium)
  const about = h('p.tel-facts.quiet')
  const tools = h('div.bar.tel-tools')
  const cuts = h('div.bar.tel-tools')
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const head = curveHead()
  const place = h('div.tel-body.tel-high')
  const table_ = h('div')
  const board = h('div.bar.tel-tools')
  element.append(h('div.tel.tel-inner', h('header.tel-top', about, tools, cuts), away, head.row, place, table_, board))
  it.onAway((message) => ((away.hidden = !message), say(away, message)))
  let services = []
  const line = curve(place, it, 'metric', {
    head,
    pick: (from, to) => (Object.assign(is, { from, to }), show()),
    told(lines) {
      if (!is.service && !is.label && what.kind !== 'histogram') services = lines.map((one) => one.name)
      fill(table_, lines, (one) => one.name, (one) => {
        const [values, end] = [one.points.map((point) => point[1]), one.points.at(-1)]
        return h('div.tel-values', h('span.cut', one.name), h('b', valueOf(what, end[1])), h('span.quiet.small', `${valueOf(what, Math.min(...values))} to ${valueOf(what, Math.max(...values))}, last at ${when(end[0], now(), false)}`))
      })
      drawCuts()
    },
  })
  const pick = (name, all, chosen, then) => h('select.field', { 'aria-label': name, onchange: (event) => then(event.target.value) }, all.map(([value, says]) => h('option', { value, selected: value === chosen }, says)))
  let drawn = ''
  function drawCuts() {
    const names = [...new Set([...services, is.service].filter(Boolean))].sort()
    const now = JSON.stringify([names, is.service, is.label])
    if (now === drawn) return
    drawn = now
    put(cuts,
      names.length > 1 || is.service ? pick('Service', [['', 'All services'], ...names.map((one) => [one, one])], is.service, (value) => ((is.service = value), show())) : null,
      what.labels.length && what.kind !== 'histogram' ? pick('Split by', [['', 'Not split'], ...what.labels.map((one) => [one, `Split by ${one}`])], is.label, (value) => ((is.label = value), show())) : null)
  }
  function show() {
    const time = timeOf(is)
    put(tools, choice('Time', TIMES, time.word, (value) => (Object.assign(is, { last: value, from: '', to: '' }), show())),
      time.live ? null : h('button.pill.tight.on', { type: 'button', 'data-tip': 'Back to now', onclick: () => (Object.assign(is, { from: '', to: '' }), show()) }, between(time.from, time.to, now()), ' ×'))
    drawCuts()
    line.ask(what, time, is)
    const words = { metric: what.table, ...(is.service && { service: is.service }), ...(is.label && { label: is.label }), ...(time.word && time.word !== '1h' && { last: time.word }) }
    put(board, praetorium.pins === false ? null : [
      h('button.pill.tight', { type: 'button', onclick: (event) => praetorium.pin('metric', words, event.currentTarget) }, 'Pin to a board')])
  }
  it.know((knows) => {
    const found = knows.metric(table)
    if (!found) return what || put(place, nothing('This metric is not in the store'))
    const first = !what
    what = found
    if (!first) return
    praetorium.title(what.name)
    put(about, h('span', KINDS[what.kind] ?? what.kind), what.unit ? h('span', `unit ${what.unit}`) : null, h('span', `table ${what.table}`))
    show()
  })
  return { end: () => (line.end(), it.end()) }
}
