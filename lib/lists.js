// The traces and the logs as lists: the newest first, asked for again and again, and older ones on demand.
import { h, nothing, steady } from './dom.js'
import { logKey, logRow, traceRow } from './lines.js'
import { DAY, now } from './store.js'

const ERRORS = 17
const WARNINGS = 13

/** What both have: a box that scrolls, with the rows in it and a button below them. */
function list(praetorium, name, { word, first, step, again, ...rows }) {
  const box = h('div.scroll.tel-list')
  const older = h('button.pill.tight.tel-older', { type: 'button', hidden: true, onclick: () => ((is.most += step), again()) }, 'Show older')
  const none = () => nothing(`No ${name} ${word('text') || word('service') || word('level') ? 'match these filters' : 'in this time'}`)
  const all = steady(box, { ...rows, none })
  box.append(older)
  praetorium.keep(name, box)
  const is = {
    box,
    most: first,
    set(rows, fresh, n = rows.length) {
      all.set(rows, fresh)
      older.hidden = n < is.most
    },
    /** Something else is looked at. */
    anew: () => (is.most = first),
  }
  return is
}

export function traceList(praetorium, it, word) {
  let asked = null
  let opened = []
  let whole = new Map()
  const is = list(praetorium, 'traces', {
    word, first: 100, step: 200, again: () => ask(asked, false),
    key: (one) => one.id, draw: (one) => traceRow(praetorium, one, now()), looks: (one) => JSON.stringify(one) + (one.name === null && Math.floor(now() / 60_000)),
  })
  const draw = (fresh) => is.set(opened.map((one) => whole.get(one.id) ?? one), fresh)
  /** `fresh` when the user asked for something else: that counts at once. */
  function ask(time, fresh) {
    asked = time
    if (!it.knows.traces) return is.set([], true)
    const { span, from, to } = time
    let first = fresh
    it.live('traces', 'traces', { span, from, to, service: word('service'), text: word('text'), table: it.traces, errors: word('failed') === 'error' ? 1 : 0, limit: is.most }, ({ rows }) => {
      opened = rows
      // One whose first span is not among them began before this time, or still runs. The day is enough for where to look.
      const open = rows.filter((one) => one.name === null).map((one) => one.id).sort().slice(0, 100)
      const since = Math.floor(((time.live ? now() - span * 1000 : from) - 2 * DAY) / DAY) * DAY
      if (open.length) it.live('whole', 'traces_whole', { table: it.traces, ids: open, since }, ({ rows }) => ((whole = new Map(rows.map((one) => [one.id, one]))), draw()))
      else it.stop('whole')
      draw(first)
      first = false
    })
  }
  return { box: is.box, anew: is.anew, ask, stop: () => (it.stop('traces'), it.stop('whole')) }
}

export function logList(praetorium, it, word) {
  let asked = null
  const is = list(praetorium, 'logs', { word, first: 200, step: 400, again: () => ask(asked, false), key: logKey, draw: (one) => logRow(praetorium, one, now()) })
  function ask(time, fresh) {
    asked = time
    if (!it.knows.logs) return is.set([], true)
    const { span, from, to } = time
    let first = fresh
    it.live('logs', 'logs', { span, from, to, service: word('service'), text: word('text'), table: it.logs, level: word('level') === 'error' ? ERRORS : word('level') === 'warn' ? WARNINGS : 0, limit: is.most }, ({ rows }) => {
      is.set(rows, first)
      first = false
    })
  }
  return { box: is.box, anew: is.anew, ask, stop: () => it.stop('logs') }
}
