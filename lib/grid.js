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
/** What most want to see of a program first, where nobody has said which metrics stand on top. */
const USUAL = [/cpu.*utili[sz]ation/, /memory.(usage|used|working_set|rss)/, /(request|server).*duration/, /(io|network|disk).*(read|receive|transmit|write|io$)/, /progress/, /cpu/]
/** The place of a metric among them; the last is for all others. */
const usual = (one) => {
  const at = USUAL.findIndex((form) => form.test(one.name))
  return at < 0 || /peak|limit|_to_/.test(one.name) ? USUAL.length : at
}

/** `open()` says whether all are shown, in groups, or those that fill the first rows; `scroll` is what they scroll in. `told`
    hears how many there are, and whether more could be drawn. */
export function metricGrid(praetorium, it, reports, { word, scroll, open, told }) {
  const box = h('div.tel-metrics')
  const cards = new Map()
  let limit = MORE
  let columns = 4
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
    const place = (one) => {
      const at = top.findIndex((name) => name === one.name || name === one.table)
      return at < 0 ? top.length + usual(one) : at
    }
    const isTop = (one) => place(one) < top.length
    if (open() || text) {
      const groups = groupsOf(named.filter((one) => !isTop(one)))
      const first = named.filter(isTop).sort((a, b) => place(a) - place(b))
      if (first.length) groups.unshift({ name: 'On top', metrics: first })
      const all = groups.flatMap(({ name, metrics }) => metrics.map((metric, n) => ({ metric, group: n ? '' : name, n: metrics.length })))
      return { n: all.length, shown: all.slice(0, limit), grouped: true, more: all.length > limit }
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
    return { n: all.length, shown: shown.map((metric) => ({ metric })), grouped: false, more: all.length > shown.length }
  }
  const wide = new ResizeObserver(() => {
    // Out of sight it has no columns.
    if (!box.offsetWidth) return
    const n = getComputedStyle(box).gridTemplateColumns.split(' ').length
    if (n !== columns) (columns = n), draw()
  })
  wide.observe(box)
  function draw() {
    if (!it.knows) return
    const want = wanted()
    if (!want) return
    const { n, shown, grouped, more } = want
    told?.({ n, grouped, more })
    const keep = new Set(shown.map((one) => one.metric.table))
    for (const [table, card] of cards) if (!keep.has(table)) (seen.unobserve(card.element), card.curve.end(), cards.delete(table))
    box.classList.toggle('tel-grouped', grouped)
    if (!n) return (box.is = undefined), put(box, h('p.quiet.tel-none', it.knows.metrics.length ? (word('text') ? 'No metric that reports has this in its name' : 'No metric was sent in this time') : 'This store has no metrics yet'))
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
      wide.disconnect()
      for (const card of cards.values()) card.curve.end()
    },
  }
}
