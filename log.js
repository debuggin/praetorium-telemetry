// A line of a log at the side: the line itself with all it says, and beside it its trace, in which its span and its moment
// are marked. A press there leads to the whole trace there.
import { coloursOf } from './lib/colours.js'
import { glyph, h, nothing, put, root, say } from './lib/dom.js'
import { waterfall } from './lib/fall.js'
import { traceWords } from './lib/leads.js'
import { facts, levelOf, logFacts, stateOf } from './lib/lines.js'
import { loader } from './lib/load.js'
import { BEFORE, msOf, now, store } from './lib/store.js'
import { many, took, when } from './lib/words.js'

/** So many rows of its trace stand beside a line; of more the last ones fade. */
const ROWS = 8

export function log(element, praetorium) {
  const [at, span, ...rest] = praetorium.id.split('/')
  const service = rest.join('/')
  const it = store(praetorium)
  const box = h('div.tel-log-line')
  const place = root('tel-inner', praetorium.touch)
  place.append(box)
  element.append(place)
  praetorium.title('Log line')
  const ends = [() => it.end()]
  it.ask('log', { table: it.logs, at, service }).then((rows) => {
    const row = rows.find((one) => (one.span_id ?? '') === span) ?? rows[0]
    if (!row) return put(box, nothing('This line is not in the store any more'))
    const graph = h('section.tel-graph')
    const one = { level: row.severity_text, grade: row.severity_number }
    put(box, h('div.tel-line-self',
      h('p.tel-facts.quiet', glyph(stateOf(one.grade)), h('span', levelOf(one)), h('span', service), h('span', when(msOf(at), now()))),
      h('p.tel-box.tel-message', row.body || 'no text')), row.trace_id ? graph : null, h('div.tel-line-facts', facts(logFacts(row))))
    if (row.trace_id) return draw(graph, row.trace_id, row.span_id ?? '').catch((error) => put(graph, nothing(error.message, true)))
  }, (error) => put(box, nothing(error.message, true)))

  async function draw(graph, trace, id) {
    const since = msOf(at) - BEFORE
    const load = loader(it, trace, since)
    const [whole] = await it.ask('traces_whole', { table: it.traces, ids: [trace], since })
    // A trace may not be there: its spans come when they end, or are not kept as long as the logs.
    if (!whole) return put(graph, h('p.quiet', 'Its trace is not in the store'))
    await load.top(whole)
    if (id) await load.reach([id])
    const { spans } = load
    // What the trace is made of, and the way down to the span that wrote the line.
    const opened = new Set([...spans.tops.map((one) => one.id), ...spans.way(id), ...(spans.groupOf(id) ? [spans.groupOf(id).key] : [])])
    await Promise.all([...opened].map(load.level))
    const colours = coloursOf(await load.services())
    const rows = spans.rows({ open: (key) => opened.has(key) }).map((row) => (row.span ? { ...row, own: spans.own(row.span) } : row))
    const length = Math.max(1, Number(BigInt(whole.ended) - BigInt(whole.began)))
    const fall = waterfall({ touch: praetorium.touch, picks() {}, folds() {}, part() {} })
    ends.push(fall.end)
    const name = h('b.cut')
    say(name, whole.name ?? 'Trace without its first span')
    put(graph, h('p.tel-facts', name, h('span.quiet', took(length)), h('span.quiet', many(whole.spans, 'span')),
      h('a.tel-whole-trace.push', { href: praetorium.page('live', traceWords(trace, msOf(whole.began) - 1000, id, at)) }, h('span.pill.tight', 'Open the trace'))), fall.box)
    fall.box.inert = true
    fall.box.style.setProperty('--rows', rows.length)
    fall.box.classList.toggle('tel-goes-on', rows.length > ROWS)
    fall.draw({ from: 0, to: length, whole: [0, length], colours, moment: Number(BigInt(at) - BigInt(whole.began)), rows, chosen: id })
    fall.show(id)
  }
  return { end: () => ends.forEach((end) => end()) }
}
