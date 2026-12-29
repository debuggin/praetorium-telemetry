// The spans of a trace: which lies under which, which are equal, and where the time went. They come in pieces and in any
// order: a trace may have half a million of them, and the ones above are told last, when they end. Times are nanoseconds
// from the beginning of the trace, which a number holds exactly for a hundred days.
const before = (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)
export const endOf = (span) => span.at + span.took
const kindOf = (one) => JSON.stringify([one.name, one.service])

/** So many equal spans under one are told as one row. Two stand there themselves: a row for both would save one and cost a tap. */
const EQUAL = 3

export class Spans {
  /** Every span that is here, by its id. */
  all = new Map()
  /** The groups of those levels that are too large to be here whole, as the store counted them. */
  told = new Map()
  /** The spans whose level was asked for. */
  loaded = new Set()
  /** When anything ran right below a span, as the store says it: `[from, to]` in their order. */
  covered = new Map()
  /** What happened within a span at one moment: `{ at, is: 'event' | 'line', name, bad }`. */
  marks = new Map()
  #under = new Map()
  #sorted = new Map()
  #own = new Map()
  constructor(began) {
    this.zero = BigInt(began)
  }

  /** Rows as the queries give them; one that is there already is replaced. */
  add(rows) {
    for (const row of rows) {
      const old = this.all.get(row.id)
      const span = {
        id: row.id, parent: row.parent || null, name: row.name || 'no name', service: row.service ?? '', message: row.message || '',
        at: Number(BigInt(row.began) - this.zero), took: Number(row.took ?? 0), failed: row.status === 'STATUS_CODE_ERROR',
        n: Math.max(row.n ?? 0, old?.n ?? 0),
      }
      if (old) this.#under.get(old.parent)?.delete(old.id)
      this.all.set(span.id, span)
      if (!this.#under.has(span.parent)) this.#under.set(span.parent, new Set())
      this.#under.get(span.parent).add(span.id)
    }
    // A small trace comes whole, and does not say how many lie in each.
    for (const { parent: id } of rows) {
      const parent = this.all.get(id)
      if (parent) parent.n = Math.max(parent.n, this.#under.get(id).size)
    }
    this.#sorted.clear()
    this.#own.clear()
    return this
  }
  /** What lies directly under a span and is here, by the time it began. */
  under(id) {
    if (!this.#sorted.has(id)) this.#sorted.set(id, [...(this.#under.get(id) ?? [])].map((one) => this.all.get(one)).sort(before))
    return this.#sorted.get(id)
  }
  /** How many lie directly under a span, whether they are here or not. */
  count(id) {
    return Math.max(this.all.get(id)?.n ?? 0, this.#under.get(id)?.size ?? 0)
  }
  /** Whether all that lies directly under a span is here. */
  isWhole(id) {
    return this.under(id).length >= this.count(id)
  }
  /** When a span worked itself, as `[from, to]`, and did not wait for what lies in it; null while that is not known. */
  own(span) {
    if (span.away) return null
    if (!this.count(span.id)) return [[span.at, endOf(span)]]
    if (this.isWhole(span.id)) {
      if (!this.#own.has(span.id)) this.#own.set(span.id, waits(span, this.under(span.id)).filter((part) => !part.span).map(({ from, to }) => [from, to]).reverse())
      return this.#own.get(span.id)
    }
    const covered = this.covered.get(span.id)
    if (!covered) return null
    const own = []
    let at = span.at
    for (const [from, to] of covered) {
      if (from > at) own.push([at, Math.min(from, endOf(span))])
      at = Math.max(at, to)
      if (at >= endOf(span)) break
    }
    if (at < endOf(span)) own.push([at, endOf(span)])
    return own
  }
  /** Parents that are named by spans and are not here. */
  get missing() {
    return [...this.#under.keys()].filter((id) => id && !this.all.has(id))
  }
  /** What stands at the top: spans with no parent, and in the place of a parent that has not come one that says so. */
  get tops() {
    const away = this.missing.map((id) => {
      const under = this.under(id)
      const { at, service } = under[0]
      return { id, parent: null, name: 'Parent has not come yet', service, at, took: Math.max(...under.map(endOf)) - at, away: true, failed: false, message: '', n: under.length }
    })
    return [...this.under(null), ...away].sort(before)
  }
  /** The ids from the top down to a span, without its own. */
  way(id) {
    const way = []
    for (let at = this.all.get(id)?.parent; at && !way.includes(at); at = this.all.get(at)?.parent) way.unshift(at)
    return way
  }

  /** What stands below a span: each span, and equal ones as a group. `sees` says which count. */
  level(id, sees = () => true, whole = true) {
    const here = Map.groupBy(this.under(id).filter(sees), kindOf)
    const told = (whole && this.told.get(id)) || new Map()
    const all = []
    for (const kind of new Set([...here.keys(), ...told.keys()])) {
      const spans = here.get(kind) ?? []
      const [name, service] = JSON.parse(kind)
      const group = told.get(kind) ?? {
        n: spans.length, total: spans.reduce((sum, one) => sum + one.took, 0), most: Math.max(...spans.map((one) => one.took)),
        failed: spans.filter((one) => one.failed).length, at: spans[0].at, end: Math.max(...spans.map(endOf)),
      }
      if (group.n < EQUAL && spans.length === group.n) all.push(...spans.map((span) => ({ key: span.id, at: span.at, span })))
      else all.push({ key: `${id} ${kind}`, at: group.at, group: { ...group, name, service, spans, of: id, key: `${id} ${kind}` } })
    }
    return all.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1))
  }
  /** The group that a span is told in, or undefined when it has a row of its own. */
  groupOf(id) {
    const span = this.all.get(id)
    return span && this.level(span.parent).find(({ group }) => group && group.name === span.name && group.service === span.service)?.group
  }
  /** The keys of all that has to be open for a span to be seen. */
  opens(id) {
    const way = [...this.way(id), id]
    return [...way.slice(0, -1), ...way.map((one) => this.groupOf(one)?.key).filter(Boolean)]
  }

  /** The rows that are seen, from above. `open(key)` says what is unfolded; only what ran between `from` and `to` is there,
      and with `only` only the spans of that set. */
  rows({ open, from = -Infinity, to = Infinity, only = null }) {
    const sees = (one) => one.at <= to && endOf(one) >= from && (!only || only.has(one.id))
    const rows = []
    const put = (span, depth, above) => {
      const n = only ? this.under(span.id).filter(sees).length : this.count(span.id)
      const opened = n > 0 && open(span.id)
      rows.push({ key: span.id, span, depth, n, opened })
      if (!opened || above.has(span.id)) return
      if (!only && !this.loaded.has(span.id) && this.under(span.id).length < n) return void rows.push({ key: `waits ${span.id}`, waits: span.id, depth: depth + 1 })
      const below = new Set(above).add(span.id)
      for (const { key, span: one, group } of this.level(span.id, sees, !only)) {
        if (one) {
          put(one, depth + 1, below)
          continue
        }
        const opened = open(key)
        rows.push({ key, group, depth: depth + 1, n: group.n, opened })
        if (!opened) continue
        for (const one of group.spans) put(one, depth + 2, below)
        if (group.spans.length < group.n) rows.push({ key: `rest ${key}`, rest: group, depth: depth + 2 })
      }
    }
    for (const top of this.tops) if (sees(top)) put(top, 0, new Set())
    return rows
  }
}

/** What a span waited for, from its end back to its beginning: each moment belongs to the one below it that ran then, and
    where several did to the one that ended last, or of those that outlast it to the one that began first. Where none ran it
    is the span's own. */
export function waits(span, below) {
  const [start, end] = [span.at, endOf(span)]
  const all = below.filter((one) => one.took > 0 && one.at < end && endOf(one) > start).sort((a, b) => a.at - b.at || b.took - a.took)
  /** Of the first so many, the one that ends last. */
  const last = []
  all.forEach((one, n) => last.push(n && endOf(all[last[n - 1]]) >= endOf(one) ? last[n - 1] : n))
  const parts = []
  let n = all.length
  for (let at = end; at > start; ) {
    while (n && all[n - 1].at >= at) n--
    const ends = n ? endOf(all[last[n - 1]]) : start
    if (ends < at) {
      parts.push({ span: null, from: Math.max(start, ends), to: at })
      at = Math.max(start, ends)
      continue
    }
    let [low, high] = [0, n - 1]
    while (low < high) {
      const middle = (low + high) >> 1
      if (endOf(all[last[middle]]) >= at) high = middle
      else low = middle + 1
    }
    const from = Math.max(start, all[low].at)
    parts.push({ span: all[low], from, to: at })
    at = from
  }
  return parts
}
/** The same added up: how much of a span's time went to each kind of span below it, and how much was its own. Together they
    are all of it. */
export function shares(span, below) {
  const all = new Map()
  for (const { span: one, from, to } of waits(span, below)) {
    const kind = one ? kindOf(one) : ''
    if (!all.has(kind)) all.set(kind, { own: !one, name: one?.name, service: one?.service, time: 0, each: new Map() })
    const share = all.get(kind)
    share.time += to - from
    if (one) share.each.set(one, (share.each.get(one) ?? 0) + to - from)
  }
  return [...all.values()].map(({ each, ...share }) => {
    const [most, time] = [...each].sort((a, b) => b[1] - a[1])[0] ?? []
    return { ...share, n: below.filter((one) => one.name === share.name && one.service === share.service).length, most, mostTime: time ?? 0 }
  }).sort((a, b) => b.time - a.time)
}
