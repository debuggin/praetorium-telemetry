// The page: who reports, and below it the metrics, traces and logs of the time, service and text one asks for.
import { h, nothing, put, root, say } from './lib/dom.js'
import { metricGrid } from './lib/grid.js'
import { logList, traceList } from './lib/lists.js'
import { services } from './lib/services.js'
import { filters } from './lib/side.js'
import { store, timeOf } from './lib/store.js'
import { count } from './lib/words.js'

export function live(element, praetorium) {
  const it = store(praetorium)
  let looked = ''
  const words = () => praetorium.words
  const word = (name) => words()[name] ?? ''
  const set = (some, step = true) => praetorium.set(some, { step })

  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const { side, draw, report, bar, logs: logFilters, traces: traceFilters } = filters(praetorium, word)
  const open = h('button.pill.tel-open', { type: 'button', onclick: () => side.showPopover() }, 'Filters')
  const title = h('h2')
  const scope = h('span.small.quiet.cut')
  const names = ['Metrics', 'Traces', 'Logs'].map(() => h('h2'))
  let typing = 0
  const text = h('input.field.tel-filter', { type: 'search', placeholder: 'Filter by text or trace id', 'aria-label': 'Filter metrics, traces and logs by text', value: word('text'), oninput: () => {
    clearTimeout(typing)
    typing = setTimeout(() => set({ text: text.value.trim() }, false), 300)
  } })
  const who = h('div.tel-services')
  const allMetrics = h('div.push')
  const metricsCount = h('span.quiet.small')
  const more = h('button.pill.tight', { type: 'button', hidden: true, onclick: () => metrics.more() }, 'Show more')
  const page = root('tel-page scroll', praetorium.touch)
  const menu = root('tel-menu', praetorium.touch)
  menu.append(side, page)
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
    choose: (name) => set({ service: name === word('service') ? '' : name }),
    told: () => metrics.draw(),
    draw: report,
  })
  const metrics = metricGrid(praetorium, it, reports, {
    word, scroll: page, open: () => word('metrics') === 'all',
    told({ n, grouped, more: further }) {
      const text = word('text')
      say(metricsCount, text ? `${count(n)} with “${text}” in the name` : '')
      put(allMetrics, text || (!grouped && !further) ? null : h('button.pill.tight', { type: 'button', 'aria-pressed': String(grouped), onclick: () => set({ metrics: grouped ? '' : 'all' }) }, grouped ? 'Fewer' : `All ${count(n)}`))
      more.hidden = !grouped || !further
    },
  })
  const traces = traceList(praetorium, it, word)
  const logs = logList(praetorium, it, word)
  const card = (name, { box }) => h('section.card.tel-card', h('header.bar', name, name === names[1] ? traceFilters : logFilters), box)
  page.append(h('header.bar.tel-bar', open, bar, text), away, h('header.bar', title, scope), who,
    h('header.bar.tel-head', names[0], metricsCount, allMetrics), metrics.box, more,
    h('div.tel-two', card(names[1], traces), card(names[2], logs)))
  praetorium.keep('page', page)

  function drawBar() {
    draw()
    const service = word('service')
    say(title, service || 'Services')
    title.classList.toggle('tel-title', !!service)
    say(scope, service ? 'Activity' : 'Choose a service to see its metrics, traces and logs')
    ;['Metrics', 'Traces', 'Logs'].forEach((name, n) => say(names[n], service ? `${name} of ${service}` : name))
    if (document.activeElement !== text) text.value = word('text')
  }
  function ask(fresh = false) {
    if (!it.knows) return
    const time = timeOf(words())
    reports.ask()
    metrics.ask(fresh)
    traces.ask(time, fresh)
    logs.ask(time, fresh)
  }
  const asked = () => JSON.stringify(['last', 'from', 'to', 'service', 'text', 'failed', 'logs', 'level', 'metrics'].map(word))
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
      traces.anew()
      logs.anew()
      ask(true)
      reports.show()
    },
    end() {
      clearTimeout(typing)
      width.disconnect()
      metrics.end()
      reports.end()
      it.end()
    },
  }
}
