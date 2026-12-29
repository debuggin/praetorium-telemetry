// The same choices on the board and beside the page in the menu.
import { fill, glyph, h } from './dom.js'
import { between, now, timeOf, TIMES } from './store.js'
import { count } from './words.js'

const VIEWS = [['metrics', 'Metrics'], ['traces', 'Traces'], ['logs', 'Logs']]
const LEVELS = [['', 'All'], ['warn', 'Warnings'], ['error', 'Errors']]

export function filters(praetorium, word, board = false) {
  const set = (some) => {
    if (side.matches(':popover-open')) side.hidePopover()
    praetorium.set(some)
  }
  const view = () => board ? VIEWS.find(([key]) => key === word('show'))?.[0] ?? 'metrics' : 'page'
  const side = h('aside.scroll.tel-side', { 'aria-label': 'Telemetry filters' })
  function group(name) {
    const box = h('div.tel-parts', { role: 'group', 'aria-label': name || 'Telemetry' })
    side.append(name ? h('h2.small.quiet', name) : '', box)
    return (all) => {
      box.hidden = !all.length
      if (name) box.previousElementSibling.hidden = box.hidden
      fill(box, all, (one) => one.key, (one) => h('button.tel-part', {
        type: 'button', 'aria-pressed': String(!!one.on), disabled: !!one.idle, onclick: one.pick,
      }, one.state ? glyph(one.state) : null, h('span.lines', one.name), one.bad ? h('span.small.tel-bad.push', count(one.bad)) : null), ({ pick, ...one }) => JSON.stringify(one))
    }
  }
  const back = h('button.tel-part', { type: 'button', onclick: () => set({ service: '' }) }, '← Go back')
  side.append(back)
  const views = board && group('')
  const times = group('Time')
  const levels = group('Level')
  const logs = group('Logs')
  const services = group('Services')
  function draw() {
    back.hidden = !word('service')
    const time = timeOf(praetorium.words)
    if (board) views(VIEWS.map(([key, name]) => ({ key, name, on: key === view(), pick: () => set({ show: key === 'metrics' ? '' : key }) })))
    times([...(time.live ? [] : [{ key: 'fixed', name: `${between(time.from, time.to, now())} ×`, on: true, pick: () => set({ from: '', to: '' }) }]),
      ...TIMES.map(([key, name]) => ({ key, name, on: key === time.word, pick: () => set({ last: key === '1h' ? '' : key, from: '', to: '' }) }))])
    const idle = (key) => view() === 'metrics' || (view() === 'traces' && key === 'warn')
    const chosen = idle(word('level')) ? '' : word('level')
    levels(LEVELS.map(([key, name]) => ({ key, name, idle: idle(key), on: key === chosen, pick: () => set({ level: key }) })))
    const stream = word('logs') === 'stream'
    logs((board && view() !== 'logs') || word('service') ? [] : [
      { key: 'panels', name: 'By service', on: !stream, pick: () => set({ logs: '' }) },
      { key: 'stream', name: 'One stream', on: stream, pick: () => set({ logs: 'stream' }) },
    ])
  }
  function report(all) {
    const chosen = word('service')
    // A chosen service stays there to be let go even when nothing comes from it any more.
    const here = chosen && !all.some((one) => one.name === chosen) ? [...all, { name: chosen }] : all
    services([{ key: null, name: 'All services', on: !chosen, pick: () => set({ service: '' }) },
      ...here.filter((one) => one.name).map((one) => ({ key: one.name, name: one.name, state: one.live ? 'live' : 'past', bad: (one.failed || 0) + (one.errors || 0), on: one.name === chosen, pick: () => set({ service: one.name }) }))])
  }
  return { side, view, draw, report }
}
