// What every place of the plugin needs from the store: which tables and metrics there are, what time is looked at, and
// queries that go on until something else is asked.
import { find, metricsOf, physicalOf } from './metrics.js'
import { clock, noAnswer, when } from './words.js'

export const DAY = 86_400_000
export const TIMES = [['15m', '15 min', 900], ['1h', '1 hour', 3600], ['6h', '6 hours', 21_600], ['24h', '24 hours', 86_400], ['7d', '7 days', 604_800]]

/** The time that words speak of: the last so many seconds, or from one time to another. */
export function timeOf({ last, from, to } = {}, usual = '1h') {
  const [a, b] = [Number(from) || 0, Number(to) || 0]
  if (a > 0 && b > a) return { live: false, span: Math.max(1, Math.round((b - a) / 1000)), from: a, to: b, word: '', says: '' }
  const [word, says, span] = TIMES.find((one) => one[0] === last) ?? TIMES.find((one) => one[0] === usual)
  return { live: true, span, from: 0, to: 0, word, says }
}
/** Where a time begins and ends on the clock, when it is `now`. */
export const endsOf = (time, now) => (time.live ? { from: now - time.span * 1000, to: now } : { from: time.from, to: time.to })
export const between = (from, to, now) => (new Date(from).toDateString() === new Date(to).toDateString() ? `${when(from, now)} – ${clock(to)}` : `${when(from, now)} – ${when(to, now)}`)

/** How far before one of its lines or spans a trace is looked for. */
export const BEFORE = 2 * DAY
export const msOf = (ns) => Number(BigInt(ns) / 1_000_000n)

/** How far the clock of the store is ahead of this device's. */
let ahead = 0
/** The same from one answer. The store said `now` at some moment between the asking and the reading of its answer, and how long
    each of the two ways took nobody knows: a question waits for as long as nobody sees the page. So this device's clock counts
    as right as long as it can be, and is put right only by what the answer shows for certain. */
export const aheadOf = (now, asked, read) => Math.max(now - read, Math.min(0, now - asked))
/** The longer the time that is looked at, the less often it is asked for: over a big store that is work. */
const everyOf = ({ span = 0, from = 0 }) => (from ? 30 : span > 21_600 ? 30 : span > 3600 ? 10 : 0)
export const now = () => Date.now() + ahead

export function store(praetorium) {
  const { settings } = praetorium
  const going = new Map()
  /** The questions that got no answer. `own` is known when the store was asked whether it answers at all: true when it does. */
  const failed = new Map()
  /** Why nothing comes back from the store, or '' when something does. */
  let gone = ''
  let heard = 0
  let judging = null
  let says = ''
  const told = new Set()
  let tables = null
  let columns = null
  const it = {
    traces: settings.traces,
    logs: settings.logs,
    /** Null until it is known. */
    knows: null,
    /** Asks again and again under a name; the same name with other values takes the place of the old one. Where `wrong` is
        given, its place says itself that this question has no answer: `wrong(message, gone)`, with `gone` when none has. */
    live(name, query, values, show, wrong) {
      const is = JSON.stringify([query, values])
      if (going.get(name)?.is === is) return
      it.stop(name)
      const one = { is, stop: null }
      going.set(name, one)
      const mine = () => going.get(name) === one
      const stop = praetorium.live(query, values, (answer) => {
        if (!mine()) return
        failed.delete(name)
        heard++
        gone = ''
        tell()
        show(answer)
      }, (message) => {
        if (!mine()) return
        failed.set(name, { query, message, wrong })
        judge()
      }, { every: everyOf(values) })
      if (mine()) one.stop = stop
      else stop()
    },
    stop(name) {
      going.get(name)?.stop?.()
      going.delete(name)
      failed.delete(name)
      if (!failed.size) gone = ''
      tell()
    },
    /** Those whose names begin so, but the ones that are still wanted. */
    stopAll(begins = '', but = new Set()) {
      for (const name of [...going.keys()]) if (name.startsWith(begins) && !but.has(name)) it.stop(name)
    },
    ask: async (query, values) => (await praetorium.ask(query, values)).rows,
    /** Calls back each time it is known which tables there are, and when that changes. */
    know(then) {
      const both = () => {
        if (!tables || !columns) return
        const names = new Set(tables.map((one) => one.table_name))
        const metrics = metricsOf(tables, columns)
        const physical = physicalOf(tables)
        it.knows = {
          metrics,
          metric: (name) => find(metrics, name),
          physical: physical && columns.some((one) => one.table_name === physical && one.column_name === 'service_name') ? physical : null,
          traces: names.has(it.traces),
          logs: names.has(it.logs),
        }
        then(it.knows)
      }
      // The tables come each time the page is seen again. Asked only then, the question for the time doesn't wait.
      it.live('tables', 'tables', {}, ({ rows }) => ((tables = rows), time(), both()))
      it.live('labels', 'labels', {}, ({ rows }) => ((columns = rows), both()))
    },
    /** Tells what has no answer and no place of its own that says so, or '' when all is well again: `then(message, gone)`, with
        `gone` when nothing comes back from the store. */
    onAway(then) {
      told.add(then)
    },
    end() {
      it.stopAll()
      told.clear()
    },
  }
  function time() {
    const asked = Date.now()
    return it.ask('clock', {}).then(([{ now }]) => ((ahead = aheadOf(Number(now), asked, Date.now())), ''), (error) => error.message)
  }
  /** A question failed. The one for the time needs no table: when that gets an answer, the fault is the question's own. */
  async function judge() {
    if (judging) return
    const before = heard
    judging = time()
    const message = await judging
    judging = null
    gone = heard === before ? message : ''
    const fresh = [...failed.values()].filter((one) => one.own === undefined)
    for (const one of fresh) one.own = !gone
    tell()
    for (const one of fresh) one.wrong?.(one.message, !!gone)
  }
  function tell() {
    const own = [...failed.values()].find((one) => one.own && !one.wrong)
    const is = gone || (own ? noAnswer(own.query, own.message) : '')
    if (is === says) return
    says = is
    for (const then of told) then(is, !!gone)
  }
  return it
}
