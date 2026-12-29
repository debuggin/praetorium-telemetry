// The same choices on the board and beside the page in the menu.
import { choice, fill, glyph, h, put } from './dom.js'
import { between, now, timeOf, TIMES } from './store.js'
import { count } from './words.js'

const VIEWS = [['metrics', 'Metrics'], ['traces', 'Traces'], ['logs', 'Logs']]

export function filters(praetorium, word) {
  const set = (some) => {
    if (side.matches(':popover-open')) side.hidePopover()
    praetorium.set(some)
  }
  const initial = 'metrics'
  const view = () => VIEWS.find(([key]) => key === word('show'))?.[0] ?? initial
  const views = h('div.tel-parts', { role: 'group', 'aria-label': 'Telemetry' })
  const back = h('button.tel-part', { type: 'button', onclick: () => set({ service: '' }) }, '← Go back')
  const services = h('div.tel-parts', { role: 'group', 'aria-label': 'Services' })
  const side = h('aside.scroll.tel-side', { 'aria-label': 'Telemetry filters' }, h('h2.small.quiet', 'Services'), services, h('h2.small.quiet', 'View'), views, back)
  const bar = h('div.tel-pills')
  function draw() {
    const service = word('service')
    back.hidden = !service
    const time = timeOf(praetorium.words)
    fill(views, VIEWS.map(([key, name]) => ({ key, name, on: key === view() })), (one) => one.key, (one) =>
      h('button.tel-part', { type: 'button', 'aria-pressed': String(one.on), onclick: () => set({ show: one.key === initial ? '' : one.key }) }, h('span.lines', one.name)))
    put(bar, service ? h('h2.tel-title', service) : null,
      choice('Time', TIMES, time.word, (last) => set({ last: last === '1h' ? '' : last, from: '', to: '' })),
      time.live ? null : h('button.pill.tight.on', { type: 'button', onclick: () => set({ from: '', to: '' }) }, between(time.from, time.to, now()), ' ×'),
      view() === 'logs' ? choice('Level', [['', 'All'], ['warn', 'Warnings'], ['error', 'Errors']], word('level'), (level) => set({ level })) : null,
      view() === 'logs' && !service ? choice('Logs', [['', 'By service'], ['stream', 'One stream']], word('logs'), (logs) => set({ logs })) : null)
  }
  function report(all) {
    const chosen = word('service')
    const here = chosen && !all.some((one) => one.name === chosen) ? [...all, { name: chosen }] : all
    fill(services, [{ name: '' }, ...here.filter((one) => one.name)], (one) => one.name, (one) => {
      const bad = (one.failed || 0) + (one.errors || 0)
      return h('button.tel-part', { type: 'button', 'aria-pressed': String(one.name === chosen), onclick: () => set({ service: one.name }) },
        one.name ? glyph(one.live ? 'live' : 'past') : null, h('span.lines', one.name || 'All services'), bad ? h('span.small.tel-bad.push', count(bad)) : null)
    }, (one) => JSON.stringify([one.name === chosen, one.live, one.failed, one.errors]))
  }
  return { side, view, draw, report, bar }
}
