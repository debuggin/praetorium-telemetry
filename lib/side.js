// The same choices on the board and beside the page in the menu.
import { choice, fill, glyph, h, put } from './dom.js'
import { between, now, timeOf, TIMES } from './store.js'

const VIEWS = [['metrics', 'Metrics'], ['traces', 'Traces'], ['logs', 'Logs'], ['map', 'Map']]
/** The calls that a line of the map led to: only their traces are listed then. */
const CALLS = { caller: '', called: '', named: '', failed: '' }

/** Who was called, when only the traces with some calls are asked for. */
export const callsIn = (word) => word('called') || (word('named') && JSON.parse(word('named'))[0]) || ''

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
      h('button.tel-part', { type: 'button', 'aria-pressed': String(one.on), onclick: () => set({ show: one.key === initial ? '' : one.key, ...CALLS }) }, h('span.lines', one.name)))
    const groups = [choice('Time', TIMES, time.word, (last) => set({ last: last === '1h' ? '' : last, from: '', to: '' }))]
    if (view() === 'logs') {
      groups.push(choice('Level', [['', 'All'], ['warn', 'Warnings'], ['error', 'Errors']], word('level'), (level) => set({ level })))
      if (!service) groups.push(choice('Logs', [['', 'Service'], ['stream', 'Stream']], word('logs'), (logs) => set({ logs })))
    }
    put(bar, service ? h('h2.tel-title', service) : null, h('praetorium-filters', groups),
      time.live ? null : h('button.pill.tight.on', { type: 'button', onclick: () => set({ from: '', to: '' }) }, between(time.from, time.to, now()), ' ×'),
      view() === 'traces' && callsIn(word) ? h('button.pill.tight.on.tel-calls', { type: 'button', onclick: () => set(CALLS) }, h('span.cut', `${word('failed') ? 'Failed calls' : 'Calls'} ${word('caller') || 'no name'} → ${callsIn(word)}`), ' ×') : null)
  }
  function report(all) {
    const chosen = word('service')
    const here = chosen && !all.some((one) => one.name === chosen) ? [...all, { name: chosen }] : all
    fill(services, [{ name: '' }, ...here.filter((one) => one.name)], (one) => one.name, (one) => {
      const bad = !!(one.failed || one.errors)
      return h('button.tel-part', {
        type: 'button', 'aria-pressed': String(one.name === chosen), onclick: () => set({ service: one.name, ...CALLS }),
        'aria-description': bad ? 'Has errors' : null, 'data-errors': bad,
      }, one.name ? glyph(one.live ? 'live' : 'past') : null, h('span.lines', one.name || 'All services'))
    }, (one) => JSON.stringify([one.name === chosen, one.live, !!(one.failed || one.errors)]))
  }
  return { side, view, draw, report, bar }
}
