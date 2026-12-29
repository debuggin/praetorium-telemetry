// Brings the spans of a trace: a small one whole, of a large one only the levels that are unfolded.
import { Spans } from './spans.js'
import { parsed } from './lines.js'
import { msOf } from './store.js'

/** A trace of up to so many spans is asked for whole. */
const SMALL = 1000
/** So many spans of one level are asked for, the longest first. Of a larger level the store adds up the equal ones. */
const LEVEL = 5000
/** So many of those that failed or were searched for are listed. */
export const FOUND = 300
/** How many attributes one query looks through. */
const COLUMNS = 24

/** When an event happened, in nanoseconds since 1970; null when it doesn't say so. */
export function timeOf(event) {
  const time = event?.time ?? event?.time_unix_nano ?? event?.timestamp
  if (/^\d{16,}$/.test(String(time))) return BigInt(time)
  const [, whole, part = ''] = /^(\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d)(?:\.(\d+))?/.exec(String(time)) ?? []
  const ms = whole ? Date.parse(`${whole.replace(' ', 'T')}Z`) : NaN
  return Number.isNaN(ms) ? null : BigInt(ms) * 1_000_000n + BigInt(part.slice(0, 9).padEnd(9, '0'))
}

export function loader(it, trace, since) {
  const values = { table: it.traces, trace, since }
  let whole = null
  let spans = null
  let columns = null
  /** The time that is shown, in milliseconds since 1970, and the levels that were asked for only as far as they are in it. */
  let part = { from: 0, to: 0 }
  const cut = new Set()
  const going = new Map()
  /** The spans of which it is known what happened within them. */
  const looked = new Set()
  const is = {
    get spans() {
      return spans
    },
    get large() {
      return whole.spans > SMALL
    },
    /** The spans at the top, or all. It is asked again when the trace has grown. */
    async top(now) {
      whole = now
      spans ??= new Spans(whole.began)
      part = part.to ? part : ends()
      looked.clear()
      spans.covered.clear()
      if (!is.large) return void spans.add(await it.ask('trace_spans', { ...values, limit: SMALL }))
      spans.add(await it.ask('trace_top', { ...values, limit: LEVEL }))
      const again = [...spans.loaded]
      spans.loaded.clear()
      await Promise.all(again.map(is.level))
    },
    /** What lies directly under a span. */
    level(id) {
      if (!is.large || spans.loaded.has(id) || !spans.count(id)) return Promise.resolve()
      if (!going.has(id)) going.set(id, (async () => {
        const { from, to } = part
        const given = { ...values, parent: id, from, to }
        const rows = await it.ask('trace_level', { ...given, limit: LEVEL })
        const groups = rows.length === LEVEL ? await it.ask('trace_groups', given) : null
        spans.add(rows)
        if (groups) {
          cut.add(id)
          const offset = (ns) => Number(BigInt(ns) - spans.zero)
          spans.told.set(id, new Map(groups.map(({ name, service, n, total, most, failed, began, ended }) => [JSON.stringify([name || 'no name', service ?? '']), { n, total: Number(total), most: Number(most), failed, at: offset(began), end: offset(ended) }])))
        } else spans.told.delete(id)
        spans.loaded.add(id)
      })().finally(() => going.delete(id)))
      return going.get(id)
    },
    /** What the bars of these spans have to tell: when they worked themselves, and what happened within them. */
    async tells(ids) {
      const some = ids.filter((id) => spans.all.has(id))
      const parents = some.filter((id) => !spans.isWhole(id) && !spans.covered.has(id))
      const fresh = some.filter((id) => !looked.has(id))
      if (!parents.length && !fresh.length) return false
      for (const id of fresh) looked.add(id)
      const gap = Math.floor(((part.to - part.from) * 1e6) / 2000)
      const [covered, events, lines] = await Promise.all([
        parents.length ? it.ask('trace_covered', { ...values, parents, gap }) : [],
        fresh.length ? it.ask('trace_events', { ...values, ids: fresh }) : [],
        // A store may have no logs.
        fresh.length ? it.ask('trace_lines', { ...values, table: it.logs, ids: fresh }).catch(() => []) : [],
      ])
      const offset = (ns) => Number(BigInt(ns) - spans.zero)
      for (const id of parents) spans.covered.set(id, [])
      for (const { id, began, ended } of covered) spans.covered.get(id).push([offset(began), offset(ended)])
      for (const id of fresh) spans.marks.set(id, [])
      for (const { id, events: all } of events) for (const event of [parsed(all)].flat()) {
        const at = timeOf(event)
        if (at !== null) spans.marks.get(id)?.push({ at: offset(at), is: 'event', name: event.name ?? 'event', bad: event.name === 'exception' })
      }
      for (const { id, at, grade } of lines) spans.marks.get(id)?.push({ at: offset(at), is: 'line', name: 'log line', bad: grade >= 17 })
      return true
    },
    /** Another part of the time is shown. Of the levels that were too large other spans are the longest there. */
    async shows(from, to) {
      part = from === null ? ends() : { from: msOf(spans.zero) + Math.floor(from / 1e6), to: msOf(spans.zero) + Math.ceil(to / 1e6) }
      // Gaps that could not be seen may be now.
      spans.covered.clear()
      const again = [...cut]
      cut.clear()
      for (const id of again) spans.loaded.delete(id)
      await Promise.all(again.map(is.level))
    },
    /** The spans of these ids, and all that they lie under. */
    async reach(ids) {
      let wanted = ids.filter((one) => one && !spans.all.has(one))
      const sought = new Set()
      do {
        for (const one of wanted) sought.add(one)
        if (wanted.length) spans.add(await it.ask('trace_named', { ...values, ids: wanted }))
        wanted = is.large ? spans.missing.filter((one) => !sought.has(one)) : []
      } while (wanted.length)
    },
    /** The ids of the spans that failed, by the time they began. */
    async failed() {
      if (!whole.errors) return []
      if (!is.large) return [...spans.all.values()].filter((one) => one.failed).sort((a, b) => a.at - b.at).map((one) => one.id)
      const rows = await it.ask('trace_failed', { ...values, limit: FOUND })
      spans.add(rows)
      return rows.map((row) => row.id)
    },
    /** The ids of the spans that have a text in their name or in one of their attributes, and how many there are. */
    async search(text) {
      columns ??= (await it.ask('trace_columns', { table: it.traces })).map((row) => row.name)
      const parts = Array.from({ length: Math.max(1, Math.ceil(columns.length / COLUMNS)) }, (_, n) => columns.slice(n * COLUMNS, (n + 1) * COLUMNS))
      const all = await Promise.all(parts.map((some) => it.ask('trace_search', {
        ...values, text, limit: FOUND, ...Object.fromEntries(Array.from({ length: COLUMNS }, (_, n) => [`c${n + 1}`, some[n] ?? some[0] ?? 'span_id'])),
      })))
      const ids = [...new Set(all.flat().map((row) => row.id))]
      return { ids, total: Math.max(ids.length, ...all.map((rows) => rows[0]?.total ?? 0)) }
    },
    async services() {
      if (!is.large) return [...new Set([...spans.all.values()].map((one) => one.service))].sort()
      return (await it.ask('trace_services', values)).map((row) => row.service ?? '').sort()
    },
  }
  const ends = () => ({ from: msOf(whole.began) - 1, to: msOf(whole.ended) + 1 })
  return is
}
