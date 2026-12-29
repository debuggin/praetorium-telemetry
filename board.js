// The page beside the cards of a board: at the left what one looks at, as in Praetorium's Tasks, and over all the rest every
// metric, every trace or every line of the logs. It is used by finger, and never empty: something is always chosen.
import { h, put, root } from './lib/dom.js'
import { metricGrid } from './lib/grid.js'
import { logList, traceList } from './lib/lists.js'
import { services } from './lib/services.js'
import { filters } from './lib/side.js'
import { store, timeOf } from './lib/store.js'

export function live(element, praetorium) {
  const it = store(praetorium)
  const word = (name) => praetorium.words[name] ?? ''
  const { side, view, report, draw } = filters(praetorium, word, true)
  // A board that is opened begins with what is now, also when one looked at another time when it was left.
  if (word('from')) praetorium.set({ from: '', to: '' }, { step: false })

  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const page = h('div.scroll.tel-page')
  const more = h('div.tel-further', { hidden: true })
  const reports = services(null, it, {
    time: () => timeOf(praetorium.words),
    told: () => metrics.draw(),
    draw: report,
  })
  const metrics = metricGrid(praetorium, it, reports, { word, scroll: page, open: () => true, told: ({ more: further }) => (more.hidden = !further) })
  page.append(metrics.box, more)
  // Further ones come when one gets near the end of those that are drawn.
  const near = new IntersectionObserver((all) => all.at(-1).isIntersecting && (metrics.more(), near.unobserve(more), near.observe(more)), { root: page, rootMargin: '600px' })
  near.observe(more)
  const traces = traceList(praetorium, it, word)
  const logs = logList(praetorium, it, word)
  praetorium.keep('metrics', page)
  const card = ({ box }) => h('section.card.tel-card', box)
  const views = { metrics: page, traces: card(traces), logs: card(logs) }
  const title = h('h2.tel-title')
  const rest = h('div.tel-rest', title, away, Object.values(views))
  const all = root('tel-whole', praetorium.touch)
  all.append(h('div.tel-board', side, rest))
  element.append(all)

  function show() {
    draw()
    title.hidden = !word('service')
    title.textContent = word('service')
    for (const [key, box] of Object.entries(views)) box.hidden = key !== view()
  }
  function ask(fresh = false) {
    if (!it.knows) return
    const time = timeOf(praetorium.words)
    reports.ask()
    if (view() === 'metrics') metrics.ask(fresh)
    for (const [key, list] of Object.entries({ traces, logs })) key === view() ? list.ask(time, fresh) : list.stop()
  }
  const asked = () => JSON.stringify(['show', 'last', 'from', 'to', 'service', 'level'].map(word))
  it.onAway((message) => {
    away.hidden = !message
    put(away, message ? ['The store does not answer, so nothing new comes in. The page goes on by itself when it is back. ', h('span.quiet.small', message)] : null)
    rest.classList.toggle('tel-off', !!message)
  })
  show()
  let looked = asked()
  let began = false
  it.know(() => (ask(!began), (began = true)))
  return {
    change() {
      show()
      if (looked === asked()) return
      looked = asked()
      traces.anew()
      logs.anew()
      ask(true)
      reports.show()
    },
    end() {
      near.disconnect()
      metrics.end()
      reports.end()
      it.end()
    },
  }
}
