// The ways to a trace. It takes the whole place of the page that led to it, which waits below and is there again, as it was
// left, when one goes back.
import { h } from './dom.js'
import { trace } from '../trace.js'

/** A trace that is looked for from a time on, in milliseconds, as words of the page: `at` is the span to show and `line` the
    line of a log one came by, by its time. */
export const traceWords = (id, since, at = '', line = '') => ({ trace: `${id}/${Math.floor(since)}`, at: at ?? '', line: line ? String(line) : '' })
const NONE = { trace: '', at: '', line: '' }

/** A row that leads to a trace. */
export function traceLink(praetorium, words) {
  return h('a.row.who', { href: praetorium.page('live', words), 'data-trace': JSON.stringify(words) })
}

/** What a page is given, so that it can rest while something else has its place: it asks for nothing then. */
function resting(praetorium) {
  const lives = new Set()
  let rests = false
  const live = (...given) => {
    const one = { begin: () => (one.stop = praetorium.live(...given)), stop: null }
    lives.add(one)
    if (!rests) one.begin()
    return () => (one.stop?.(), lives.delete(one))
  }
  return {
    given: new Proxy(praetorium, { get: (is, name) => {
      if (name === 'live') return live
      const value = Reflect.get(is, name, is)
      return typeof value === 'function' ? value.bind(is) : value
    } }),
    rest(now) {
      if (now === rests) return
      rests = now
      for (const one of lives) now ? (one.stop?.(), (one.stop = null)) : one.begin()
    },
  }
}

/** A page that shows a trace in its whole place when its words name one. */
export const withTrace = (page, onBoard = false) => (element, praetorium) => {
  // A board that is opened begins with what is now, and not with the trace that was looked at when it was left.
  if (onBoard && praetorium.words.trace) praetorium.set(NONE, { step: false })
  const under = h('div.tel-under')
  const over = h('div.tel-upon', { hidden: true })
  element.append(h('div.tel-places', under, over))
  const { given, rest } = resting(praetorium)
  let is = ''
  let open = null
  let below = null
  /** What was chosen on the page before the trace came. */
  let was = null
  const links = () => [...under.querySelectorAll('a[data-trace]')].map((link) => JSON.parse(link.dataset.trace))
  /** From this trace to the next one of the list below. */
  function nextTo(id) {
    const all = links()
    const at = all.findIndex((one) => one.trace.startsWith(`${id}/`))
    if (at < 0 || all.length < 2) return null
    const arrow = (says, name, to) => h('button.tel-arrow', { type: 'button', 'aria-label': name, 'data-tip': name, disabled: !all[to], onclick: () => praetorium.set(all[to]) }, says)
    return h('span.tel-stepper', arrow('‹', 'The trace before', at - 1), h('span.quiet.small', `${at + 1} of ${all.length}`), arrow('›', 'The next trace', at + 1))
  }
  /** Whether one came from elsewhere straight to the trace. */
  let straight = true
  const back = () => (straight && history.length > 1 ? history.back() : praetorium.set({ ...was, ...NONE }))
  function turn() {
    const { trace: id = '', at = '', line = '', ...words } = praetorium.words
    if (!id) {
      was = words
      straight = false
    }
    if (id === is && (id || below)) return id ? open.change({ at, line }) : below.change?.()
    is = id
    open?.end()
    open = null
    over.replaceChildren()
    under.inert = !!id
    over.hidden = !id
    rest(!!id)
    if (!id) return below ? below.change?.() : void (below = page(under, given) ?? {})
    const [name, since] = id.split('/')
    open = trace(over, praetorium, { id: name, since: Number(since) || 0, at, line, back, onBoard, nextTo: nextTo(name) })
  }
  under.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-trace]')
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return
    const words = JSON.parse(link.dataset.trace)
    // What is open at the side is left behind, which only the address itself does.
    if (/[?&]way=/.test(location.hash)) return void (link.href = praetorium.page('live', { ...praetorium.words, ...words }))
    event.preventDefault()
    praetorium.set(words)
  })
  turn()
  return {
    change: turn,
    end() {
      open?.end()
      below?.end?.()
    },
  }
}
