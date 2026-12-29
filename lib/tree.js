// The spans of a trace as a tree. They come in pieces and in any order: a trace may have half a million of them, and the
// ones above are told last, when they end.
const before = (a, b) => (a.began < b.began ? -1 : a.began > b.began ? 1 : a.id < b.id ? -1 : 1)

export class Tree {
  /** Every span that is there, by its id. */
  spans = new Map()
  #under = new Map()
  /** How many lie directly under a span in the store, where that is known. */
  counts = new Map()

  /** Rows as the queries give them; one that is there already is replaced. */
  add(rows) {
    for (const row of rows) {
      const span = { ...row, parent: row.parent || null, began: BigInt(row.began), took: BigInt(row.took ?? 0), failed: row.status === 'STATUS_CODE_ERROR' }
      const old = this.spans.get(span.id)
      if (old) this.#under.get(old.parent)?.delete(old.id)
      this.spans.set(span.id, span)
      if (!this.#under.has(span.parent)) this.#under.set(span.parent, new Set())
      this.#under.get(span.parent).add(span.id)
    }
    return this
  }
  under(id) {
    return [...(this.#under.get(id) ?? [])].map((one) => this.spans.get(one)).sort(before)
  }
  /** How many lie under a span, whether they are here or not. */
  count(id) {
    return Math.max(this.counts.get(id) ?? 0, this.#under.get(id)?.size ?? 0)
  }
  /** Parents that are named by spans and are not here. */
  get missing() {
    return [...this.#under.keys()].filter((id) => id && !this.spans.has(id))
  }
  /** What stands at the top: spans with no parent, and in the place of a parent that has not come one that says so. */
  get tops() {
    const away = this.missing.map((id) => {
      const under = this.under(id)
      const end = under.reduce((last, one) => (one.began + one.took > last ? one.began + one.took : last), 0n)
      return { id, parent: null, name: '', service: under[0].service, began: under[0].began, took: end - under[0].began, away: true, failed: false }
    })
    return [...this.under(null), ...away].sort(before)
  }
  /** The ids from the top down to a span, without its own. */
  way(id) {
    const way = []
    for (let at = this.spans.get(id)?.parent; at && !way.includes(at); at = this.spans.get(at)?.parent) way.unshift(at)
    return way
  }
  /** The rows that are seen, from above: every span below its parent, and those of one parent by the time they began. */
  rows(open) {
    const rows = []
    const walk = (span, depth, above) => {
      const n = this.count(span.id)
      const opened = open.has(span.id) && n > 0
      rows.push({ span, depth, n, opened })
      if (!opened || above.has(span.id)) return
      const under = this.under(span.id)
      for (const one of under) walk(one, depth + 1, new Set(above).add(span.id))
      if (under.length < n) rows.push({ more: n - under.length, of: span.id, skip: under.length, depth: depth + 1 })
    }
    for (const top of this.tops) walk(top, 0, new Set())
    return rows
  }
}
