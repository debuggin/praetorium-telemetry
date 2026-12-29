// What stands beside the waterfall: all of the chosen span, or of a group of equal ones.
import { glyph, h, put } from './dom.js'
import { copies, entries, facts, levelOf, logFacts, parsed, stateOf } from './lines.js'
import { moment } from './scale.js'
import { timeOf } from './load.js'
import { endOf, shares } from './spans.js'
import { msOf, now } from './store.js'
import { count, many, took, when } from './words.js'

const percent = (part) => (part >= 0.9995 ? '100%' : part >= 0.0995 ? `${Math.round(part * 100)}%` : part >= 0.001 ? `${(part * 100).toFixed(1)}%` : '< 0.1%')
/** So many rows, and all when there is only one more: what has room to say so has room for it. */
const some = (all, n = 6) => (all.length <= n + 1 ? all : all.slice(0, n))

/** Which sections are folded, for every span that is chosen; those that nobody asked for yet are. */
const folded = new Map([['Where its time went', true], ['Where it comes from', true]])
/** A part of what is told, with its name and how much there is; it folds. */
const section = (name, n, ...inside) => {
  const own = h('details.tel-section', { open: !folded.get(name) }, h('summary', { onclick: () => folded.set(name, own.open) }, h('span', name), n === null ? null : h('span.quiet', count(n))), inside)
  return own
}

/** Numbers with what they mean, beside each other. */
const numbers = (all) => h('dl.tel-numbers', all.filter(Boolean).map(([name, value, more]) => h('div', h('dt.quiet.small', name), h('dd', value, more ? h('span.quiet.small', more) : null))))

/** Where the time of a span went. All rows together are all of it. */
function wentOf(span, below, { colours, lacks, chooses }) {
  const all = shares(span, below)
  if (!below.length || !span.took) return null
  const box = h('div')
  const draw = (whole) => {
    const seen = whole ? all : some(all)
    put(box, seen.map((one) => {
      const says = one.own ? (lacks ? `Itself, and ${many(lacks, 'shorter span')}` : 'Itself') : one.name
      const inside = [
        h('span.tel-went-name', h('span.cut', says), one.n > 1 ? h('span.quiet.small', `× ${count(one.n)}`) : null),
        h('span.tel-share', { 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(0.5, (one.time / span.took) * 100).toFixed(1)}%;background:${one.own ? 'var(--ash)' : (colours.get(one.service) ?? 'var(--ash)')}` })),
        h('span.tel-num', took(one.time)), h('span.tel-num.quiet', percent(one.time / span.took))]
      return one.own ? h('div.tel-went', inside) : h('button.tel-went', { type: 'button', onclick: () => chooses(one.most.id) }, inside)
    }), seen.length < all.length ? h('button.pill.tight', { type: 'button', onclick: () => draw(true) }, `Show all ${count(all.length)}`) : null)
  }
  draw(false)
  return section('Where its time went', null, box)
}

/** A line of a log; a press tells all it says of itself. */
export function logLine(it, one, { opened = false, says = '' } = {}) {
  const box = h('div')
  const row = h('button.tel-line.row', { type: 'button', 'aria-expanded': 'false', onclick: turn },
    glyph(stateOf(one.grade)), h('span.tel-said', h('span.tel-message', one.body || 'no text'), h('span.small.quiet.tel-facts', levelOf(one))), h('time.small.quiet', says || when(msOf(one.at), now())))
  function turn() {
    const open = row.getAttribute('aria-expanded') !== 'true'
    row.setAttribute('aria-expanded', String(open))
    if (!open) return put(box)
    it.ask('log', { table: it.logs, at: String(one.at), service: one.service ?? '' }).then((rows) => {
      const is = rows.find((row) => row.body === one.body && row.span_id === one.span) ?? rows[0]
      if (row.getAttribute('aria-expanded') === 'true') put(box, h('div.tel-box', (is && facts(logFacts(is))) ?? h('p.quiet', 'It says nothing else of itself')))
    }, (error) => put(box, error.message))
  }
  if (opened) turn()
  return h('div', { 'data-line': one.at }, row, box)
}

/** The way from the top down to a span; each step leads there. */
const path = (spans, id, chooses) => {
  // One that has not come yet has no name to tell.
  const way = spans.way(id).filter((one) => spans.all.has(one))
  return way.length ? h('nav.tel-way-to.small', { 'aria-label': 'The spans it lies in' }, way.map((one) => h('button', { type: 'button', onclick: () => chooses(one) }, spans.all.get(one).name))) : null
}

/** Draws a span into a box. `lines` are its lines of the log, of which one may be the `line` one came by. */
export function aboutSpan(box, span, { it, values, spans, whole, colours, chooses, goes, line, zero, isStill, alone }) {
  const all = whole[1] - whole[0]
  // Of the span that is the whole trace there is nothing to compare.
  const isTop = !span.parent
  const below = spans.under(span.id)
  const n = spans.count(span.id)
  const known = !n || below.length === n || spans.loaded.has(span.id)
  const own = known ? shares(span, below).find((one) => one.own)?.time ?? 0 : null
  const lacks = known ? Math.max(0, n - below.length) : 0
  const about = h('div', h('p.quiet', 'Loading'))
  // Where all lines of the trace stand beside it, only the one that one came by is told here as well.
  const says = h('div', { class: line ? null : 'tel-own-lines' })
  const went = h('div', known ? wentOf(span, below, { colours, lacks, chooses }) : null)
  const [told, copy] = [h('span.tel-copied.small', { role: 'status' }), h('button.pill.tight.push', { type: 'button', disabled: true }, 'Copy')]
  put(box, path(spans, span.id, chooses),
    h('header.tel-about-head', span.failed ? glyph('failed') : h('i.tel-point', { style: `--colour:${colours.get(span.service) ?? 'var(--ash)'}` }), h('h2', span.name), copy, told),
    span.message ? h('p.tel-message', { class: `tel-message${span.failed ? ' tel-bad' : ''}` }, span.message) : null,
    numbers([
      span.took ? ['Took', took(span.took)] : null, all && span.took && !isTop ? ['Of the whole trace', percent(span.took / all)] : null,
      own !== null && n && span.took ? ['Its own time', took(own), percent(own / span.took)] : null,
      ...(isTop ? [] : span.took ? [['Began after', moment(span.at, all)], ['Ended after', moment(endOf(span), all)]] : [['Happened after', moment(span.at, all)]]),
    ]),
    about, says, went)
  it.ask('span', { ...values, id: span.id }).then(([row]) => {
    if (!isStill()) return
    if (!row) return put(about, h('p.quiet', 'This span is not in the store any more'))
    const part = (begins) => Object.entries(row).filter(([name]) => name.startsWith(begins)).map(([name, value]) => [name.slice(begins.length), value])
    const own = part('span_attributes.').filter(([, value]) => value !== null && value !== '')
    copy.disabled = false
    copy.onclick = () => copies(JSON.stringify(Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && value !== '').map(([name, value]) => [name, parsed(value)])), null, 2), told)
    const events = parsed(row.span_events)
    const links = parsed(row.span_links)
    const at = (event) => {
      const time = timeOf(event)
      return time === null ? '' : `+${moment(Number(time - BigInt(zero)) - span.at, span.took)}`
    }
    put(about,
      own.length ? section('Attributes', own.length, facts(own)) : null,
      Array.isArray(events) && events.length ? section('Events', events.length, events.map((event) => h('div.tel-event', h('p', h('b', event.name ?? 'event'), h('span.quiet.push', at(event))), facts(entries(event.attributes))))) : null,
      Array.isArray(links) && links.length ? section('Links', links.length, links.map((link) => h('div.tel-event', h('button.pill.tight', { type: 'button', onclick: () => goes(link.trace_id, link.span_id) }, 'Open the linked trace'), facts([['trace', link.trace_id], ['span', link.span_id], ...entries(link.attributes)])))) : null)
    const began = BigInt(zero) + BigInt(span.at)
    const from = section('Where it comes from', null, facts([['service', row.service_name], ['began', `${when(msOf(began), now())}.${String(began % 1_000_000_000n).padStart(9, '0').slice(0, 6)}`],
      ['kind', String(row.span_kind ?? '').replace('SPAN_KIND_', '').toLowerCase()], ['scope', [row.scope_name, row.scope_version].filter(Boolean).join(' ')], ...part('resource_attributes.'), ['span', row.span_id], ['trace', row.trace_id]]))
    // Of a span that says nothing of itself this is all there is to see.
    if (!about.firstChild) for (const one of [went.firstChild, from]) if (one) one.open = true
    went.after(from)
  }, (error) => isStill() && put(about, h('p.tel-bad', error.message)))
  let most = 50
  const askLines = () => it.ask('trace_logs', { table: it.logs, trace: values.trace, since: values.since, span: span.id, from: 0, to: 0, limit: most }).then((rows) => {
    if (!isStill() || !rows.length) return
    put(says, section(rows.length < most ? 'Log lines' : 'Log lines, the first', rows.length,
      rows.map((one) => logLine(it, one, { opened: String(one.at) === line, says: moment(Number(BigInt(one.at) - BigInt(zero)), all) })),
      rows.length < most ? null : h('button.pill.tight', { type: 'button', onclick: () => ((most += 200), askLines()) }, 'Show more')))
    // Its lines stand before what never changes when one came by one of them.
    if (line) about.before(says)
  }, () => {})
  // Of a single span they stand beside it.
  if (it.logs && !alone) askLines()
}

/** Draws a group of equal spans. */
export function aboutGroup(box, group, { spans, whole, colours, chooses }) {
  const all = whole[1] - whole[0]
  const row = (one) => h('button.tel-went.tel-slow', { type: 'button', onclick: () => chooses(one.id) },
    h('span.tel-went-name', one.failed ? glyph('failed') : null, h('span.quiet', `after ${moment(one.at, all)}`)), h('span.tel-num', one.took ? took(one.took) : ''))
  const list = (name, ones) => (ones.length ? section(name, name === 'The slowest' ? null : ones.length, some(ones).map(row)) : null)
  put(box, path(spans, group.spans[0]?.id, chooses),
    h('header.tel-about-head', group.failed ? glyph('failed') : h('i.tel-point', { style: `--colour:${colours.get(group.service) ?? 'var(--ash)'}` }), h('h2', group.name, h('span.quiet', ` × ${count(group.n)}`))),
    numbers([['Equal spans', count(group.n)], group.failed ? ['Failed', count(group.failed)] : null, ...(group.total ? [['The slowest took', took(group.most)], ['The mean', took(group.total / group.n)], ['In all', took(group.total)]] : []), ['From first to last', took(group.end - group.at)]]),
    list('That failed', group.spans.filter((one) => one.failed)),
    group.total ? list('The slowest', group.spans.toSorted((a, b) => b.took - a.took)) : null)
}
