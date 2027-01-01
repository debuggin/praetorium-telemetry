// The metrics as cards in one grid, each asked for only while it is seen. They follow each other without a gap; the name of a
// group stands above the card with which it begins.
import { rowsOf } from './chart.js'
import { curve } from './curve.js'
import { fill, h, put } from './dom.js'
import { groupsOf } from './metrics.js'
import { timeOf } from './store.js'
import { count } from './words.js'

/** So many more are drawn at a time: whole rows, however many columns there are. */
const MORE = 24

export function metricGrid(praetorium, it, reports, { word, scroll, told }) {
  const box = h('div.tel-metrics')
  const cards = new Map()
  let limit = MORE
  const seen = new IntersectionObserver((all) => {
    for (const { target, isIntersecting } of all) {
      const card = cards.get(target.dataset.table)
      if (!card) continue
      card.seen = isIntersecting
      askCard(card)
    }
  }, { root: scroll, rootMargin: '200px' })
  function askCard(card) {
    if (card.seen) card.curve.ask(card.metric, timeOf(praetorium.words), { service: word('service') })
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
    const place = (one) => top.findIndex((name) => name === one.name || name === one.table)
    const groups = groupsOf(named.filter((one) => place(one) < 0))
    const first = named.filter((one) => place(one) >= 0).sort((a, b) => place(a) - place(b))
    if (first.length) groups.unshift({ name: 'On top', metrics: first })
    return groups.flatMap(({ name, metrics }) => metrics.map((metric, n) => ({ metric, group: n ? '' : name, n: metrics.length })))
  }
  function draw() {
    if (!it.knows) return
    const want = wanted()
    if (!want) return cards.size ? undefined : put(box, h('p.quiet.tel-none', 'Waiting for the store to say which metrics report'))
    const shown = want.slice(0, limit)
    told(want.length > limit)
    const keep = new Set(shown.map((one) => one.metric.table))
    for (const [table, card] of cards) if (!keep.has(table)) (seen.unobserve(card.element), card.curve.end(), cards.delete(table))
    if (!shown.length) return (box.is = undefined), put(box, h('p.quiet.tel-none', it.knows.metrics.length ? (word('text') ? 'No metric that reports has this in its name' : 'No metric was sent in this time') : 'This store has no metrics yet'))
    fill(box, shown, (one) => one.metric.table, ({ metric }) => {
      const about = h('span.quiet.small.push')
      const name = praetorium.link(praetorium.own('metric', ''), '')
      name.className = ''
      name.replaceChildren(h('span.cut', metric.name))
      const body = h('div.tel-body')
      const group = h('h3.tel-group')
      const element = h('div.tel-place', { 'data-table': metric.table }, group, h('section.card.tel-metric', h('header', name, about), body))
      const card = { metric, element, group, name, seen: false, curve: curve(body, it, `metric ${metric.table}`, { head: { about }, pick: (from, to) => praetorium.set({ from: String(from), to: String(to) }) }) }
      cards.set(metric.table, card)
      leads(card)
      seen.observe(element)
      return element
    }, () => '')
    for (const { metric, group, n } of shown) {
      const card = cards.get(metric.table)
      put(card.group, group ? [h('span.cut', group), h('span.quiet.small', count(n))] : null)
      // The rows its lines will need are kept free from the start, so that nothing moves when they come.
      card.element.style.setProperty('--lines', rowsOf(Math.max(1, reports.senders(metric.id, word('service'))) * (metric.kind === 'histogram' ? 2 : 1)))
    }
  }
  /** The details of a metric show the same time and service as the page. */
  function leads(card) {
    const { last = '', from = '', to = '' } = praetorium.words
    const thing = praetorium.own('metric', [card.metric.table, word('service'), from && to ? `${from}-${to}` : last].join('/').replace(/\/+$/, ''))
    const link = praetorium.link(thing, '')
    for (const name of ['href', 'data-in']) if (link.hasAttribute(name)) card.name.setAttribute(name, link.getAttribute(name))
  }
  return {
    box,
    draw,
    more: () => ((limit += MORE), draw()),
    /** Something else is looked at. */
    ask(anew = false) {
      if (anew) limit = MORE
      for (const card of cards.values()) leads(card), askCard(card)
      draw()
    },
    end() {
      seen.disconnect()
      for (const card of cards.values()) card.curve.end()
    },
  }
}
