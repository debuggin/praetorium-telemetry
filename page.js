// The page: who reports, and below it the metrics, traces and logs of the time, service and text one asks for.
import { h, nothing, put, root, say } from './lib/dom.js'
import { metricGrid } from './lib/grid.js'
import { logList, traceList } from './lib/lists.js'
import { services } from './lib/services.js'
import { filters } from './lib/side.js'
import { store, timeOf } from './lib/store.js'
import { count } from './lib/words.js'

export function live(element, praetorium, board = false) {
  const it = store(praetorium)
  let looked = ''
  const words = () => praetorium.words
  const word = (name) => words()[name] ?? ''
  const set = (some, step = true) => praetorium.set(some, { step })

  if (board && word('from')) set({ from: '', to: '' }, false)
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const { side, draw, report, view, bar, logs: logFilters, traces: traceFilters } = filters(praetorium, word, board)
  const open = h('button.pill.tel-open', { type: 'button', onclick: () => side.showPopover() }, 'Services & view')
  const title = h('h2')
  const scope = h('span.small.quiet.cut')
  const headings = ['Metrics', 'Traces', 'Logs']
  const names = headings.map(() => h('h2'))
  let typing = 0
  const text = h('input.field.tel-filter', { type: 'search', placeholder: 'Filter by text or trace id', 'aria-label': 'Filter metrics, traces and logs by text', value: word('text'), oninput: () => {
    clearTimeout(typing)
    typing = setTimeout(() => set({ text: text.value.trim() }, false), 300)
  } })
  const who = h('div.tel-services')
  const allMetrics = h('div.push')
  const metricsCount = h('span.quiet.small')
  const more = h('button.pill.tight', { type: 'button', hidden: true, onclick: () => metrics.more() }, 'Show more')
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
    choose: (name) => set({ service: name === word('service') ? '' : name }),
    told: () => metrics.draw(),
    draw: report,
  })
  const metrics = metricGrid(praetorium, it, reports, {
    word, scroll: page, open: () => view() === 'metrics' || word('metrics') === 'all',
    told({ n, grouped, more: further }) {
      furtherDown.hidden = view() !== 'metrics' || !further
      if (view() !== 'overview') return
      const text = word('text')
      say(metricsCount, text ? `${count(n)} with “${text}” in the name` : '')
      put(allMetrics, text || (!grouped && !further) ? null : h('button.pill.tight', { type: 'button', 'aria-pressed': String(grouped), onclick: () => set({ metrics: grouped ? '' : 'all' }) }, grouped ? 'Fewer' : `All ${count(n)}`))
      more.hidden = !grouped || !further
    },
  })
  const traces = traceList(praetorium, it, word)
  const logs = logList(praetorium, it, word)
  const activity = h('header.bar', title, scope)
  const metricsHead = h('header.bar.tel-head', names[0], metricsCount, allMetrics)
  const traceHead = h('header.bar', names[1])
  const logHead = h('header.bar', names[2])
  const traceCard = h('section.card.tel-card', traceHead, traces.box)
  const logCard = h('section.card.tel-card', logHead, logs.box)
  const both = h('div.tel-two', traceCard, logCard)
  const furtherDown = h('div.tel-further', { hidden: true })
  page.append(activity, who, metricsHead, metrics.box, furtherDown, more, both)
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
    const overview = view() === 'overview'
    page.hidden = !overview && view() !== 'metrics'
    for (const part of [activity, who, metricsHead, both, traceHead]) part.hidden = !overview
    if (overview) {
      traceHead.append(traceFilters)
      logHead.append(logFilters)
      if (traceCard.parentNode !== both) both.prepend(traceCard)
      if (logs.box.parentNode !== logCard) logCard.append(logs.box)
    } else {
      more.hidden = true
      if (view() === 'traces') rest.append(traceCard)
      else if (traceCard.parentNode !== both) both.prepend(traceCard)
      if (view() === 'logs') rest.append(logs.box)
      else if (logs.box.parentNode !== logCard) logCard.append(logs.box)
    }
    const service = word('service')
    say(title, service || 'Services')
    title.classList.toggle('tel-title', !!service)
    say(scope, service ? 'Activity' : 'Choose a service to see its metrics, traces and logs')
    headings.forEach((name, n) => say(names[n], service ? `${name} of ${service}` : name))
    if (document.activeElement !== text) text.value = word('text')
  }
  function ask(fresh = false) {
    if (!it.knows) return
    const time = timeOf(words())
    reports.ask()
    if (!page.hidden) metrics.ask(fresh)
    for (const [key, list] of Object.entries({ traces, logs })) {
      if (view() === 'overview' || view() === key) list.ask(time, fresh)
      else list.stop()
    }
  }
  const asked = () => JSON.stringify(['show', 'last', 'from', 'to', 'service', 'text', 'failed', 'logs', 'level', 'metrics'].map(word))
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
      logs.stop()
      near.disconnect()
      width.disconnect()
      metrics.end()
      reports.end()
      it.end()
    },
  }
}
