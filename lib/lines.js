// The rows of logs and traces, the same on the page, at the side and on a board.
import { copy, glyph, h, say } from './dom.js'
import { traceLink, traceWords } from './leads.js'
import { BEFORE, msOf } from './store.js'
import { count, many, took, when } from './words.js'

/** How bad a line of a log is, by OpenTelemetry's numbers for it: 17 and more are errors, 13 to 16 warnings. */
export const stateOf = (grade) => (grade >= 17 ? 'failed' : grade >= 13 ? 'warned' : 'past')
export const levelOf = (one) => one.level || (one.grade >= 17 ? 'ERROR' : one.grade >= 13 ? 'WARN' : one.grade >= 9 ? 'INFO' : one.grade ? 'DEBUG' : '')

/** A line of a log. It leads to the line itself, which shows its trace beside it; a span that failed leads to its trace. */
export function logRow(praetorium, one, now, showService = true) {
  const at = msOf(one.at)
  const row = one.isSpan ? traceLink(praetorium, traceWords(one.trace, at - 1000, one.span)) : praetorium.link(praetorium.own('log', `${one.at}/${one.span ?? ''}/${one.service ?? ''}`), '')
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
  const row = traceLink(praetorium, traceWords(one.id, one.name === null ? msOf(one.began) - BEFORE : msOf(one.began) - 1000))
  row.classList.add('tel-line')
  const running = one.name === null && now - msOf(one.ended) < 120_000
  row.replaceChildren(glyph(one.errors ? 'failed' : running ? 'live' : one.name === null ? 'waits' : 'past'),
    h('span.tel-said', h('span.lines', one.name ?? (running ? 'Still running' : 'Its first span has not come')),
      h('span.small.quiet.tel-facts', h('span', one.service ?? one.other), h('span', many(one.spans, 'span')), one.errors ? h('span.tel-bad', `${count(one.errors)} failed`) : null)),
    h('span.tel-took', running ? '' : took(BigInt(one.ended) - BigInt(one.began)), h('time.small.quiet', when(msOf(one.began), now))))
  return row
}

/** A long name goes on in the next line after one of its parts, not within a word. */
const broken = (name) => name.split(/(?<=[._/-])/).flatMap((part, n) => (n ? [h('wbr'), part] : [part]))

/** What a span or a line of a log says of itself, names below names and values below values. Nothing is left out but what is
    empty. A press copies the value. */
export function facts(all) {
  const shown = all.filter(([, value]) => value !== null && value !== undefined && value !== '' && !(typeof value === 'object' && !Object.keys(value).length))
  if (!shown.length) return null
  return h('div.tel-fact-list', shown.map(([name, value]) => {
    const is = parsed(value)
    // What has parts of its own folds, as the spans do.
    if (is && typeof is === 'object') return h('details.tel-parts-of', { open: Object.keys(is).length < 8 }, h('summary', h('span.quiet', broken(name)), h('span.quiet.small', Array.isArray(is) ? `[${is.length}]` : `{${Object.keys(is).length}}`)), facts(Object.entries(is)))
    const says = String(value)
    const told = h('span.tel-copied.small', { role: 'status' })
    return h('button.tel-fact', { type: 'button', onclick: (event) => {
      // Who marks a part of it wants that part.
      if (event.detail && String(getSelection())) return
      copies(says, told)
    } }, h('span.quiet', broken(name)), h('span', says), told)
  }))
}
/** Copies a text and says so for a moment. */
export const copies = (text, told) => copy(text).then(() => 'Copied', (error) => error.message).then((says) => {
  say(told, says)
  setTimeout(() => say(told, ''), 1400)
})
/** A value of the kind JSON, which comes as an object or as its text. */
export function parsed(value) {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value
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
