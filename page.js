// The page: who reports, and below it the metrics, traces and logs of the time, service and text one asks for, or the map of
// who calls whom.
import { h, nothing, put, root, say } from './lib/dom.js'
import { metricGrid } from './lib/grid.js'
import { logList, traceList } from './lib/lists.js'
import { serviceMap } from './lib/map.js'
import { services } from './lib/services.js'
import { callsIn, filters } from './lib/side.js'
import { store, timeOf } from './lib/store.js'

export function live(element, praetorium, board = false) {
  const it = store(praetorium)
  const words = () => praetorium.words
  const word = (name) => words()[name] ?? ''
  const set = (some, step = true) => praetorium.set(some, { step })

  if (board && word('from')) set({ from: '', to: '' }, false)
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const { side, draw, report, view, bar } = filters(praetorium, word)
  const open = h('button.pill.tel-open', { type: 'button', onclick: () => side.showPopover() }, 'Services & view')
  const title = h('h2')
  const scope = h('span.small.quiet')
  let typing = 0
  const text = h('input.field.tel-filter', { type: 'search', placeholder: 'Filter by text or trace id', 'aria-label': 'Filter metrics, traces and logs by text', value: word('text'), oninput: () => {
    clearTimeout(typing)
    typing = setTimeout(() => set({ text: text.value.trim() }, false), 300)
  } })
  const who = h('div.tel-services')
  const page = h('div.scroll.tel-page')
  const top = h('header.tel-bar', open, bar, board ? null : text)
  const rest = h('div.tel-rest', top, away, page)
  const menu = root(board ? 'tel-menu tel-whole' : 'tel-menu', praetorium.touch)
  menu.append(side, rest)
  element.append(menu)
  const width = new ResizeObserver(() => {
    const narrow = menu.clientWidth <= 760 || praetorium.phone
    open.hidden = !narrow
    side.toggleAttribute('popover', narrow)
  })
  width.observe(menu)

  const reports = services(who, it, {
    time: () => timeOf(words()),
    chosen: () => word('service'),
    choose: (service) => set({ service }),
    told: (all, fresh) => {
      report(all)
      map.services(fresh ? all : null)
    },
    reporting: () => page.hidden || metrics.draw(),
  })
  const furtherDown = h('div.tel-further', { hidden: true })
  const metrics = metricGrid(praetorium, it, reports, {
    word, scroll: page, told: (more) => (furtherDown.hidden = !more),
  })
  const traces = traceList(praetorium, it, word)
  const logs = logList(praetorium, it, word)
  const map = serviceMap(praetorium, it, word, { choose: (service) => set({ service }) })
  page.append(h('header.bar', title, scope), who, metrics.box, furtherDown)
  const views = { metrics: page, traces: h('section.card.tel-card', traces.box), logs: logs.box, map: map.box }
  rest.append(views.traces, views.logs, views.map)
  const near = new IntersectionObserver((all) => {
    if (!all.at(-1).isIntersecting) return
    metrics.more()
    near.unobserve(furtherDown)
    near.observe(furtherDown)
  }, { root: page, rootMargin: '600px' })
  near.observe(furtherDown)
  praetorium.keep('page', page)

  function drawBar() {
    draw()
    text.hidden = view() === 'map' || (view() === 'traces' && !!callsIn(word))
    for (const [key, box] of Object.entries(views)) box.hidden = key !== view()
    say(title, word('service') ? 'Activity' : 'Services')
    say(scope, word('service') ? '' : 'Choose a service to see its metrics, traces and logs')
    if (document.activeElement !== text) text.value = word('text')
  }
  function ask(fresh = false) {
    if (!it.knows) return
    const time = timeOf(words())
    reports.ask()
    if (!page.hidden) metrics.ask(fresh)
    for (const [key, list] of Object.entries({ traces, logs, map })) {
      if (view() === key) list.ask(time, fresh)
      else list.stop()
    }
  }
  const asked = () => JSON.stringify(['show', 'last', 'from', 'to', 'service', 'text', 'logs', 'level', 'caller', 'called', 'named', 'failed'].map(word))
  let nowhere = null
  it.onAway((message, gone) => {
    away.hidden = !message
    put(away, gone ? ['The store does not answer, so nothing new comes in. The page goes on by itself when it is back. ', h('span.quiet.small', message)] : message)
    rest.classList.toggle('tel-off', !!gone)
    nowhere?.remove()
    nowhere = null
    if (gone && !it.knows) page.append((nowhere = nothing('Nothing to show until the store answers', true)))
  })
  drawBar()
  let looked = asked()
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
      traces.anew()
      logs.anew()
      ask(true)
    },
    end() {
      clearTimeout(typing)
      logs.stop()
      map.end()
      near.disconnect()
      width.disconnect()
      metrics.end()
      reports.end()
      it.end()
    },
  }
}
