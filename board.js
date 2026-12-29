// The page beside the cards of a board: at the left what one looks at, as in Praetorium's Tasks, and over all the rest every
// metric, every trace or every line of the logs. It is used by finger, and never empty: something is always chosen.
import { fill, glyph, h, put, root } from './lib/dom.js'
import { metricGrid } from './lib/grid.js'
import { logList, traceList } from './lib/lists.js'
import { services } from './lib/services.js'
import { between, now, store, timeOf, TIMES } from './lib/store.js'
import { count } from './lib/words.js'

const VIEWS = [['metrics', 'Metrics'], ['traces', 'Traces'], ['logs', 'Logs']]
/** Each with the views in which it leaves anything out. */
const LEVELS = [['', 'All', ['traces', 'logs']], ['warn', 'Warnings', ['logs']], ['error', 'Errors', ['traces', 'logs']]]

export function live(element, praetorium) {
  const it = store(praetorium)
  const word = (name) => praetorium.words[name] ?? ''
  const set = (some) => praetorium.set(some)
  const view = () => (VIEWS.some(([key]) => key === word('show')) ? word('show') : 'metrics')
  // A board that is opened begins with what is now, also when one looked at another time when it was left.
  if (word('from')) praetorium.set({ from: '', to: '' }, { step: false })

  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const side = h('aside.scroll.tel-side', { 'aria-label': 'What of the telemetry' })
  const groups = ['', 'Time', 'Level', 'Services'].map((name) => {
    const box = h('div.tel-parts', { role: 'group', 'aria-label': name || 'Telemetry' })
    side.append(name ? h('h2.small.quiet', name) : '', box)
    return box
  })
  /** The entries of a group, of which one is marked. */
  const parts = (box, all) => fill(box, all, (one) => one.key, (one) => h('button.tel-part', { type: 'button', 'aria-pressed': String(!!one.on), disabled: !!one.idle, onclick: one.pick },
    one.state ? glyph(one.state) : null, h('span.lines', one.name), one.bad ? h('span.small.tel-bad.push', count(one.bad)) : null), ({ pick, ...one }) => JSON.stringify(one))

  const page = h('div.scroll.tel-page')
  const more = h('div.tel-further', { hidden: true })
  const reports = services(null, it, {
    time: () => timeOf(praetorium.words),
    told: () => metrics.draw(),
    draw(all) {
      const chosen = word('service')
      // One that is chosen stays there to be let go, also when nothing comes from it any more.
      const here = chosen && !all.some((one) => one.name === chosen) ? [...all, { name: chosen }] : all
      parts(groups[3], [{ key: ' all', name: 'All services', on: !chosen, pick: () => set({ service: '' }) },
        ...here.map((one) => ({ key: one.name, name: one.name || 'no name', state: one.live ? 'live' : 'past', bad: (one.failed || 0) + (one.errors || 0), on: one.name === chosen, pick: () => set({ service: one.name }) }))])
    },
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
  const rest = h('div.tel-rest', away, Object.values(views))
  const all = root('tel-whole', praetorium.touch)
  all.append(h('div.tel-board', side, rest))
  element.append(all)

  function draw() {
    const time = timeOf(praetorium.words)
    parts(groups[0], VIEWS.map(([key, name]) => ({ key, name, on: key === view(), pick: () => set({ show: key === 'metrics' ? '' : key }) })))
    parts(groups[1], [...(time.live ? [] : [{ key: 'fixed', name: `${between(time.from, time.to, now())} ×`, on: true, pick: () => set({ from: '', to: '' }) }]),
      ...TIMES.map(([key, name]) => ({ key, name, on: key === time.word, pick: () => set({ last: key === '1h' ? '' : key, from: '', to: '' }) }))])
    // What makes no difference to what one sees can't be pressed, and keeps its place.
    const [levels, chosen] = [LEVELS.filter(([, , views]) => views.includes(view())).map(([key]) => key), word('level')]
    parts(groups[2], LEVELS.map(([key, name]) => ({ key, name, idle: !levels.includes(key), on: key === (levels.includes(chosen) ? chosen : ''), pick: () => set({ level: key }) })))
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
  draw()
  let looked = asked()
  let began = false
  it.know(() => (ask(!began), (began = true)))
  return {
    change() {
      draw()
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
