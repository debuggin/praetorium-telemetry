// The traces and the logs as lists: the newest first, asked for again and again, and older ones on demand.
import { namingOf } from './calls.js'
import { fill, h, nothing, put, say, steady } from './dom.js'
import { logKey, logRow, traceRow } from './lines.js'
import { callsIn } from './side.js'
import { DAY, now } from './store.js'
import { many } from './words.js'

/** What both have: a box that scrolls, with the rows in it and a button below them. */
function list(praetorium, name, { word, first, step, again, ...rows }) {
  const box = h('div.scroll.tel-list')
  const older = h('button.pill.tight.tel-older', { type: 'button', hidden: true, onclick: () => ((is.most += step), again()) }, 'Show older')
  const none = () => nothing(`No ${name} ${word('text') || word('service') || callsIn(word) || (name === 'logs' && word('level')) ? 'match these filters' : 'in this time'}`)
  const all = steady(box, { ...rows, none })
  box.append(older)
  if (praetorium) praetorium.keep(name, box)
  const is = {
    box,
    most: first,
    set(rows, fresh, total) {
      all.set(rows, fresh)
      older.hidden = total === undefined ? rows.length < is.most : total <= is.most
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
    word, first: 100, step: 200, again: () => ask(asked, true),
    key: (one) => one.id, draw: (one) => traceRow(praetorium, one, now()), looks: (one) => JSON.stringify(one) + (one.name === null && Math.floor(now() / 60_000)),
  })
  const draw = (fresh) => is.set(opened.map((one) => whole.get(one.id) ?? one), fresh)
  /** `fresh` when the user asked for something else: that counts at once. */
  function ask(time, fresh) {
    asked = time
    if (!it.knows.traces) return is.set([], true)
    const { span, from, to } = time
    let first = fresh
    if (callsIn(word)) return askCalls(time, fresh)
    it.stop('named')
    it.live('traces', 'traces', { span, from, to, service: word('service'), text: word('text'), table: it.traces, limit: is.most }, ({ rows }) => {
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
  /** Only the traces with some calls: first which these are, then each of them whole. */
  function askCalls(time, fresh) {
    const { span, from, to, live } = time
    const [caller, called, names] = [word('caller'), word('called'), word('named') ? JSON.parse(word('named')) : []]
    const values = { table: it.traces, span, from, to, caller, failed: word('failed') ? 1 : 0, limit: is.most }
    const has = { traces: called ? null : [], named: names.length ? null : [] }
    let first = fresh
    const show = () => {
      if (!has.traces || !has.named) return
      const last = new Map()
      for (const { id, at } of [...has.traces, ...has.named]) if (!last.has(id) || BigInt(last.get(id)) < BigInt(at)) last.set(id, at)
      const ids = [...last.keys()].sort((a, b) => (BigInt(last.get(a)) < BigInt(last.get(b)) ? 1 : -1)).slice(0, is.most)
      if (!ids.length) return it.stop('whole'), is.set([], first)
      const since = Math.floor(((live ? now() - span * 1000 : from) - 2 * DAY) / DAY) * DAY
      it.live('whole', 'traces_whole', { table: it.traces, ids, since }, ({ rows }) => {
        const all = new Map(rows.map((one) => [one.id, one]))
        opened = ids.flatMap((id) => all.get(id) ?? [])
        whole = all
        draw(first)
        first = false
      })
    }
    if (called) it.live('traces', 'call_traces', { ...values, called }, ({ rows }) => ((has.traces = rows), show()))
    else it.stop('traces')
    if (!names.length) return it.stop('named')
    it.ask('trace_columns', { table: it.traces }).then((rows) => {
      const naming = namingOf(rows.map((row) => row.name))
      if (naming && asked === time) it.live('named', 'named_traces', { ...values, names, ...naming }, ({ rows }) => ((has.named = rows), show()))
    }, () => {})
  }
  return { box: is.box, anew: is.anew, ask, stop: () => ((asked = null), ['traces', 'whole', 'named'].forEach((name) => it.stop(name))) }
}

/** A single read for visible panels at the same depth, even when hundreds of services report. */
export function logBatches(panels) {
  const seen = [...panels].filter((one) => one.visible)
  return [...Map.groupBy(seen, (one) => one.list.most)].map(([lines, group]) => ({
    lines, services: group.map((one) => one.service).sort(), limit: lines * group.length,
  }))
}

export function logList(praetorium, it, word) {
  const box = h('div.scroll.tel-logs')
  praetorium.keep('logs', box)
  const panels = new Map()
  let values
  let stream
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const panel = panels.get(target)
      if (panel) panel.visible = isIntersecting
    }
    read()
  })

  function read() {
    const keep = new Set()
    for (const batch of logBatches(panels.values())) {
      const name = `log rows ${batch.lines}`
      keep.add(name)
      const { service, ...filters } = values
      const args = stream ? { ...values, limit: batch.limit } : { ...filters, ...batch }
      it.live(name, stream ? 'logs' : 'log_panels', args, ({ rows }) => {
        const byService = Map.groupBy(rows, (row) => row.service)
        for (const panel of panels.values()) {
          if (!batch.services.includes(panel.service)) continue
          const lines = stream ? rows : byService.get(panel.service) ?? []
          panel.list.set(lines, panel.fresh, panel.total)
          panel.fresh = false
        }
      })
    }
    it.stopAll('log rows ', keep)
  }

  function draw(rows) {
    box.style.setProperty('--panels', rows.length || 1)
    fill(box, rows, (one) => one.service, ({ service }) => {
      const list = logListForPanel(() => { panel.fresh = true; read() })
      const total = h('span.small.quiet')
      const bad = h('span.small')
      const element = h('section.card.tel-card.tel-log', h('header', h('h2.cut', stream ? 'One stream' : service || 'no name'), total, bad), list.box)
      const panel = { service, list, totalLabel: total, bad, fresh: true }
      panels.set(element, panel)
      observer.observe(element)
      return element
    }, () => '')
    const counts = new Map(rows.map((one) => [one.service, one]))
    for (const [element, panel] of panels) {
      const row = counts.get(panel.service)
      if (!row) {
        observer.unobserve(element)
        panels.delete(element)
      } else if (!stream) {
        panel.total = row.n
        say(panel.totalLabel, many(row.n, 'line'))
        say(panel.bad, many(row.errors, 'error'))
        panel.bad.classList.toggle('tel-bad', !!row.errors)
      }
    }
    if (!rows.length) put(box, nothing(word('level') || word('text') || word('service') ? 'No logs match these filters' : 'No logs in this time'))
    read()
  }
  function logListForPanel(again) {
    return list(null, 'logs', { word, first: 200, step: 400, again, key: logKey, draw: (one) => logRow(praetorium, one, now(), stream) })
  }
  function stop() {
    observer.disconnect()
    panels.clear()
    it.stop('log counts')
    it.stopAll('log rows ')
    box.is = undefined
    put(box)
    values = null
  }
  function ask({ span, from, to }) {
    if (!it.knows.logs) { stop(); return draw([]) }
    if (values) return
    const service = word('service')
    values = { span, from, to, service, text: word('text'), table: it.logs, level: word('level') === 'error' ? 17 : word('level') === 'warn' ? 13 : 0 }
    stream = !service && word('logs') === 'stream'
    if (stream) draw([{ service: '' }])
    else it.live('log counts', 'log_counts', values, ({ rows }) => draw(rows))
  }
  return { box, anew: stop, ask, stop }
}
