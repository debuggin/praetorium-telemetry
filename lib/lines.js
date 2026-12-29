// The rows of logs and traces, the same on the page, at the side and on a board.
import { glyph, h } from './dom.js'
import { BEFORE, msOf, traceId } from './store.js'
import { count, many, took, when } from './words.js'

/** How bad a line of a log is, by OpenTelemetry's numbers for it: 17 and more are errors, 13 to 16 warnings. */
export const stateOf = (grade) => (grade >= 17 ? 'failed' : grade >= 13 ? 'warned' : 'past')
export const levelOf = (one) => one.level || (one.grade >= 17 ? 'ERROR' : one.grade >= 13 ? 'WARN' : one.grade >= 9 ? 'INFO' : one.grade ? 'DEBUG' : '')

/** A line of a log. It leads to its trace, and to the line itself where it has none. */
export function logRow(praetorium, one, now, showService = true) {
  const at = msOf(one.at)
  const thing = one.trace ? praetorium.own('trace', traceId(one.trace, at - BEFORE, one.span ?? '', one.at)) : praetorium.own('log', `${one.at}/${one.service ?? ''}`)
  const row = praetorium.link(thing, '')
  row.classList.add('tel-line')
  row.replaceChildren(glyph(stateOf(one.grade)),
    h('span.tel-said', h('span.lines', one.body || one.name || 'no text'), h('span.small.quiet.tel-facts', showService ? h('span', one.service || 'no name') : null, h('span', levelOf(one)))),
    h('time.small.quiet', when(at, now)))
  return row
}
/** Two lines may have the same time and span, so all that is seen of one makes its key. */
export const logKey = (one) => `${one.at} ${one.service} ${one.span} ${one.body}`

/** A trace: what it is called, how long it took and how many of its spans failed. */
export function traceRow(praetorium, one, now) {
  const row = praetorium.link(praetorium.own('trace', traceId(one.id, one.name === null ? msOf(one.began) - BEFORE : msOf(one.began) - 1000)), '')
  row.classList.add('tel-line')
  const running = one.name === null && now - msOf(one.ended) < 120_000
  row.replaceChildren(glyph(one.errors ? 'failed' : running ? 'live' : one.name === null ? 'waits' : 'past'),
    h('span.tel-said', h('span.lines', one.name ?? (running ? 'Still running' : 'Its first span has not come')),
      h('span.small.quiet.tel-facts', h('span', one.service ?? one.other), h('span', many(one.spans, 'span')), one.errors ? h('span.tel-bad', `${count(one.errors)} failed`) : null)),
    h('span.tel-took', running ? '' : took(BigInt(one.ended) - BigInt(one.began)), h('time.small.quiet', when(msOf(one.began), now))))
  return row
}

/** What a span or a line of a log says of itself, one below the other. Nothing is left out but what is empty. */
export function facts(all) {
  const shown = all.filter(([, value]) => value !== null && value !== undefined && value !== '' && !(typeof value === 'object' && !Object.keys(value).length))
  return shown.length ? h('dl.tel-dl', shown.map(([name, value]) => [h('dt', name), h('dd', typeof value === 'object' ? JSON.stringify(value) : String(value))])) : null
}
/** A value of the kind JSON, which comes as an object or as its text. */
export function parsed(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}
export const entries = (value) => {
  const is = parsed(value)
  return is && typeof is === 'object' ? Object.entries(is) : []
}
/** All of one line of a log, from the row that has every column. */
export function logFacts(row) {
  return [
    ...entries(row.log_attributes),
    ['event name', row.event_name], ['scope', [row.scope_name, row.scope_version].filter(Boolean).join(' ')], ...entries(row.scope_attributes),
    ...entries(row.resource_attributes),
  ]
}
