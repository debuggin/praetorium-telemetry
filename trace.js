// A trace at the side: its spans as a tree over time, and its logs. A small one is there at once. Of a large one only what
// is unfolded is asked for, since a trace may have half a million spans.
import { choice, fill, glyph, h, nothing, put, root, say } from './lib/dom.js'
import { entries, facts, levelOf, logFacts, logKey, parsed, stateOf } from './lib/lines.js'
import { msOf, now, store } from './lib/store.js'
import { Tree } from './lib/tree.js'
import { count, lasts, many, took, when } from './lib/words.js'

const SMALL = 1000
const PAGE = 100
/** So many rows are unfolded by themselves. */
const ROOM = 60

export function trace(element, praetorium) {
  const [id, since, focus = '', line = ''] = praetorium.id.split('/')
  const it = store(praetorium)
  const values = { table: it.traces, trace: id, since: Number(since) || 0 }
  let unfolded = false
  let whole = null
  let open = new Set()
  let said = new Set(focus ? [focus] : [])
  let failedOnly = false
  /** Whether one comes back to it; then it is unfolded as one left it. */
  let saved = false
  praetorium.keep('spans', {
    save: () => ({ open: [...open].slice(0, 500), said: [...said], failedOnly }),
    load(was) {
      if (!was) return
      saved = unfolded = true
      ;[open, said, failedOnly] = [new Set(was.open), new Set(was.said), was.failedOnly]
      if (whole) drawHead(), askSpans()
    },
  })

  let tree = new Tree()
  let few = new Tree()
  let large = null
  /** How many of the spans below one were fetched, in their order. */
  const pages = new Map()

  const about = h('p.tel-facts.quiet')
  const tools = h('div.bar.tel-tools')
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const came = h('div')
  const spans = h('div.tel-spans', { role: 'list' })
  const logsHead = h('h2', 'Logs')
  const logs = h('div')
  const olderLogs = h('button.pill.tight', { type: 'button', hidden: true, onclick: () => ((most += 400), askLogs()) }, 'Show more')
  let most = 100
  const box = root('tel-inner', praetorium.touch)
  box.append(h('header.tel-top', about, tools), away, came, spans, logsHead, logs, olderLogs)
  element.append(box)
  it.onAway((message) => ((away.hidden = !message), say(away, message)))

  function drawHead() {
    const at = now()
    const running = whole.name === null && at - msOf(whole.ended) < 120_000
    const name = whole.name ?? (running ? 'Still running' : 'Trace without its first span')
    praetorium.title(name)
    put(about, glyph(whole.errors ? 'failed' : running ? 'live' : 'past'), h('span', whole.service ?? whole.other), h('span', `began ${when(msOf(whole.began), at)}`),
      h('span', running ? `runs for ${lasts(at - msOf(whole.began))} or more` : `took ${took(BigInt(whole.ended) - BigInt(whole.began))}`),
      h('span', many(whole.spans, 'span')), whole.errors ? h('span.tel-bad', `${count(whole.errors)} failed`) : null)
    const [from, to] = [msOf(whole.began), msOf(whole.ended)]
    const room = Math.max(1000, Math.round((to - from) * 0.02))
    put(tools, whole.errors ? choice('Spans', [[false, 'All spans'], [true, `Failed ${count(whole.errors)}`]], failedOnly, (value) => {
      failedOnly = value
      drawHead()
      askSpans()
    }) : null, h('a.pill.tight', { href: praetorium.page('live', { from: String(from - room), to: String(to + room) }), 'data-tip': 'Metrics, traces and logs while it ran' }, 'Show this time'))
  }

  const wrong = (error) => ((away.hidden = false), say(away, error.message))
  /** Fetches spans by their ids, and all that they lie under. */
  async function above(into, ids) {
    let wanted = ids.filter((one) => one && !into.spans.has(one))
    const sought = new Set()
    while (wanted.length) {
      for (const one of wanted) sought.add(one)
      into.add(await it.ask('trace_named', { ...values, ids: wanted }))
      wanted = into.missing.filter((one) => !sought.has(one))
    }
  }
  async function counts(ids) {
    const unknown = ids.filter((one) => !tree.counts.has(one))
    if (!unknown.length) return
    const rows = await it.ask('trace_counts', { ...values, parents: unknown })
    for (const one of unknown) tree.counts.set(one, 0)
    for (const row of rows) tree.counts.set(row.id, row.n)
  }
  async function below(parent) {
    const skip = pages.get(parent) ?? 0
    const rows = await it.ask('trace_children', { ...values, parent, skip, limit: PAGE })
    pages.set(parent, skip + rows.length)
    tree.add(rows)
    await counts(rows.map((row) => row.id))
  }
  /** Unfolds from the top as long as there is room, so that one sees at once what the trace is made of. */
  async function unfold() {
    let level = tree.tops.filter((one) => !one.away || tree.under(one.id).length <= ROOM)
    for (let rows = level.length; level.length; ) {
      const n = level.reduce((sum, one) => sum + tree.count(one.id), 0)
      // A single one is always unfolded: below it is what one came for.
      if (!n || (rows + n > ROOM && level.length > 1)) return
      for (const one of level) if (tree.count(one.id)) {
        open.add(one.id)
        if (large && !one.away && !pages.has(one.id)) await below(one.id)
      }
      rows += n
      level = level.flatMap((one) => tree.under(one.id))
    }
  }
  /** What is being asked for the spans; a later one ends an earlier one. */
  let turn = 0
  async function askSpans() {
    const mine = ++turn
    const is = () => mine === turn
    if (failedOnly) {
      it.stop('spans')
      return it.live('spans', 'trace_failed', { ...values, limit: 300 }, async ({ rows }) => {
        few.add(rows)
        await above(few, few.missing).catch(wrong)
        if (is()) drawSpans()
      })
    }
    large = whole.spans > SMALL
    if (!large) return it.live('spans', 'trace_spans', { ...values, limit: SMALL + 1 }, async ({ rows }) => {
      if (!is()) return
      tree = new Tree().add(rows)
      await ready()
    })
    it.live('spans', 'trace_top', { ...values, limit: 200 }, async ({ rows }) => {
      if (!is()) return
      // A span that stood at the top may have got its parent since, which then stands here in its place.
      const was = tree
      tree = new Tree().add(rows)
      for (const [id, n] of was.counts) if (was.spans.has(id)) tree.counts.set(id, n)
      const again = [...open].filter((id) => was.spans.has(id) && pages.has(id))
      for (const id of again) tree.add(was.under(id).filter((one) => !tree.spans.has(one.id)))
      await counts(rows.map((row) => row.id)).catch(wrong)
      await ready()
    })
  }
  async function ready() {
    try {
      if (!unfolded) (unfolded = true), await unfold()
      else if (large) for (const id of open) if (!pages.has(id) && (tree.counts.get(id) ?? 1) > 0) await below(id)
      if (focus) {
        await above(tree, [focus])
        if (large) await counts([focus])
        for (const one of tree.way(focus)) open.add(one)
      }
    } catch (error) {
      wrong(error)
    }
    drawSpans()
    if (focus && !saved) shown()
  }
  let once = false
  function shown() {
    if (once) return
    once = true
    spans.querySelector(`[data-span="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  function drawSpans() {
    const from = failedOnly ? few : tree
    const rows = from.rows(failedOnly ? new Set([...from.spans.keys(), ...from.missing]) : open)
    const [start, end] = [BigInt(whole.began), BigInt(whole.ended)]
    const all = Number(end - start) || 1
    const parents = new Map(rows.filter((row) => row.span).map((row) => [row.span.id, row.span.service]))
    fill(spans, rows, (row) => (row.more ? `more ${row.of}` : row.span.id), (row) => {
      if (row.more) return h('div.tel-more', { style: `--d:${row.depth}` }, failedOnly ? null : h('button.pill.tight', { type: 'button', onclick: (event) => {
        event.currentTarget.disabled = true
        below(row.of).then(drawSpans, wrong)
      } }, `Show ${count(Math.min(PAGE, row.more))} more of ${count(row.more)}`))
      const { span, depth, n, opened } = row
      const left = Math.max(0, Math.min(100, (Number(span.began - start) / all) * 100))
      const wide = Math.max(0, Math.min(100 - left, (Number(span.took) / all) * 100))
      const isSaid = said.has(span.id) && !span.away
      const line = h('div.tel-span', { class: `tel-span${span.failed ? ' tel-failed' : ''}${isSaid ? ' tel-on' : ''}`, style: `--d:${depth}` },
        n && !failedOnly ? h('button.tel-fold', { type: 'button', 'aria-expanded': String(opened), 'aria-label': `${opened ? 'Fold' : 'Unfold'} ${span.name}`, 'data-tip': many(n, 'span') + ' below it', onclick: () => fold(span.id) }, opened ? '−' : '+') : h('i'),
        h('button.tel-what', { type: 'button', disabled: span.away, 'aria-expanded': String(isSaid), onclick: () => tell(span.id) },
          h('span.cut', span.away ? 'Parent has not come yet' : span.name || 'no name'),
          row.depth && parents.get(span.parent) === span.service ? null : h('span.quiet.small.cut', span.service)),
        h('span.tel-track', { 'aria-hidden': 'true' }, h('i', { style: `left:${left.toFixed(2)}%;width:${wide.toFixed(2)}%` })),
        h('span.tel-dur.small', span.away ? '' : took(span.took)))
      return h('div', { role: 'listitem', 'data-span': span.id, class: 'tel-item' }, line, isSaid ? spanBox(span) : null)
    }, (row) => JSON.stringify(row.more ? row : [row.depth, row.n, row.opened, said.has(row.span.id), row.span.name, row.span.failed, String(row.span.took), row.span.away, failedOnly, String(all), parents.get(row.span.parent)]))
    if (!rows.length) (spans.is = undefined), put(spans, nothing('No spans here'))
  }
  function fold(id) {
    if (open.delete(id)) return drawSpans()
    open.add(id)
    if (large && !pages.has(id) && tree.spans.has(id)) below(id).then(drawSpans, wrong)
    else drawSpans()
  }
  function tell(id) {
    if (!said.delete(id)) said.add(id)
    drawSpans()
  }
  /** All that a span says of itself, and its logs. */
  function spanBox(span) {
    const box = h('div.tel-box', h('span.quiet', '…'))
    Promise.all([it.ask('span', { ...values, id: span.id }), it.logs && it.knows?.logs !== false ? it.ask('trace_logs', { table: it.logs, trace: id, since: values.since, span: span.id, limit: 50 }).catch(() => []) : []]).then(([[row], lines]) => {
      if (!row) return put(box, 'This span is gone from the store')
      const part = (begins) => Object.entries(row).filter(([name]) => name.startsWith(begins)).map(([name, value]) => [name.slice(begins.length), value])
      const events = parsed(row.span_events)
      put(box,
        row.span_status_message ? h('p.tel-message', { class: span.failed ? 'tel-bad' : '' }, row.span_status_message) : null,
        facts([['began', `${when(msOf(span.began), now())}.${String(span.began % 1_000_000_000n).padStart(9, '0').slice(0, 6)}`], ['took', took(span.took)], ['service', row.service_name], ['kind', String(row.span_kind ?? '').replace('SPAN_KIND_', '').toLowerCase()], ...part('span_attributes.')]),
        Array.isArray(events) && events.length ? [h('h3', 'Events'), events.map((event) => h('div', h('b', event.name ?? 'event'), facts(entries(event.attributes))))] : null,
        h('details', h('summary.quiet.small', 'Where it comes from'), facts([['span', row.span_id], ['trace', row.trace_id], ['scope', [row.scope_name, row.scope_version].filter(Boolean).join(' ')], ...part('resource_attributes.')])),
        lines.length ? [h('h3', lines.length < 50 ? many(lines.length, 'log line') : 'Its first 50 log lines'), lines.map((one) => logLine(one, false))] : h('p.quiet.small', 'It has no logs of its own'))
    }, (error) => put(box, error.message))
    return box
  }
  /** A line of the logs; a click tells all of it. */
  function logLine(one, leads = true) {
    const box = h('div')
    const row = h('button.tel-line.row', { type: 'button', 'aria-expanded': 'false', onclick: () => {
      const is = row.getAttribute('aria-expanded') === 'true'
      row.setAttribute('aria-expanded', String(!is))
      if (is) put(box)
      else wholeLine(box, one, leads)
    } }, glyph(stateOf(one.grade)), h('span.tel-said', h('span.lines', one.body || 'no text'), h('span.small.quiet.tel-facts', h('span', one.service), h('span', levelOf(one)))), h('time.small.quiet', when(msOf(one.at), now())))
    return h('div', row, box)
  }
  function wholeLine(box, one, leads) {
    it.ask('log', { table: it.logs, at: String(one.at), service: one.service ?? '' }).then((rows) => {
      const row = rows.find((row) => row.body === one.body && row.span_id === one.span) ?? rows[0]
      put(box, h('div.tel-box', h('p.tel-message', one.body), row ? facts(logFacts(row)) : null,
        leads && one.span ? h('button.pill.tight', { type: 'button', onclick: () => showSpan(one.span) }, 'Show its span') : null))
    }, (error) => put(box, error.message))
  }
  async function showSpan(span) {
    if (failedOnly) (failedOnly = false), drawHead(), askSpans()
    await above(tree, [span]).catch(wrong)
    if (large) await counts([span]).catch(wrong)
    for (const one of tree.way(span)) open.add(one)
    said.add(span)
    drawSpans()
    spans.querySelector(`[data-span="${CSS.escape(span)}"]`)?.scrollIntoView({ block: 'center' })
  }
  function askLogs() {
    it.live('logs', 'trace_logs', { table: it.logs, trace: id, since: values.since, span: '', limit: most }, ({ rows }) => {
      fill(logs, rows, logKey, (one) => logLine(one))
      put(logsHead, rows.length < most ? `Logs, ${count(rows.length)}` : `Logs, the first ${count(most)}`)
      olderLogs.hidden = rows.length < most
      if (!rows.length) put(logs, h('p.quiet.small', 'No line of a log names this trace'))
      const by = line && !came.firstChild && rows.find((one) => String(one.at) === line && (one.span ?? '') === focus)
      if (by) cameBy(by)
    }, () => {})
  }
  /** The line that led here stands first, whole. */
  function cameBy(one) {
    const box = h('div')
    came.replaceChildren(h('h2', 'The log line'), box)
    wholeLine(box, one, true)
  }

  it.live('whole', 'traces_whole', { table: values.table, ids: [id], since: values.since }, ({ rows }) => {
    if (!rows.length) return (spans.is = undefined), put(spans, nothing('This trace is not in the store, or not any more'))
    const first = !whole
    const grown = whole && whole.spans !== rows[0].spans
    whole = rows[0]
    drawHead()
    if (first) askSpans()
    else if (grown && large) {
      // The spans that are unfolded may have got more below them.
      tree.counts.clear()
      counts([...tree.spans.keys()].slice(0, 5000)).then(drawSpans, wrong)
    } else if (grown && whole.spans > SMALL) askSpans()
    else drawSpans()
  })
  askLogs()
  if (line) it.ask('trace_logs', { table: it.logs, trace: id, since: values.since, span: focus, limit: 1000 }).then((rows) => {
    const by = rows.find((one) => String(one.at) === line)
    if (by && !came.firstChild) cameBy(by)
  }, () => {})
  return { end: () => it.end() }
}

/** A line of a log that belongs to no trace. */
export function log(element, praetorium) {
  const [at, ...rest] = praetorium.id.split('/')
  const service = rest.join('/')
  const it = store(praetorium)
  const box = root('tel-inner', praetorium.touch)
  element.append(box)
  praetorium.title('Log line')
  it.ask('log', { table: it.logs, at, service }).then(([row]) => put(box, row ? [
    h('header.tel-top', h('p.tel-facts.quiet', glyph(stateOf(row.severity_number)), h('span', service), h('span', row.severity_text), h('span', when(msOf(at), now())))),
    h('p.tel-box.tel-message', row.body), facts(logFacts(row))] : nothing('This line is not in the store any more')), (error) => put(box, nothing(error.message, true)))
  return { end: () => it.end() }
}
