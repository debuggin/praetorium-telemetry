// The time that a picture of a trace shows: which times are named on it, and the bars of spans in it, in pixels.
import { endOf } from './spans.js'
import { count } from './words.js'

const S = 1e9
const ROUND = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10_800, 21_600, 43_200, 86_400].map((n) => n * S)

/** A time from the beginning of the trace, as exact as `step` needs it. */
export function offset(ns, step, most = Math.abs(ns)) {
  const sign = ns < 0 ? '-' : ''
  const at = Math.abs(ns)
  const digits = (size) => Math.max(0, -Math.floor(Math.log10(step / size) + 1e-9))
  if (most >= 60 * S) {
    const s = Number((at / S).toFixed(digits(S)))
    const two = (n, more = 0) => n.toFixed(more).padStart(more ? 3 + more : 2, '0')
    return `${sign}${s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60, digits(S))}`
  }
  const [size, unit] = most >= S ? [S, 's'] : most >= 1e6 ? [1e6, 'ms'] : most >= 1e3 ? [1e3, 'µs'] : [1, 'ns']
  const [whole, part] = (at / size).toFixed(digits(size)).split('.')
  return `${sign}${count(Number(whole))}${part ? `.${part}` : ''} ${unit}`
}
/** The time of one moment: to the millisecond, or to a thousandth of what the trace took when that is less. */
export const moment = (ns, whole) => offset(ns, Math.max(1, Math.min(1e6, 10 ** Math.floor(Math.log10(Math.max(1, whole / 1000))))), Math.max(whole, Math.abs(ns)))
/** Round times between two, about as many as have room. */
export function ticks(from, to, room) {
  const least = (to - from) / Math.max(1, room)
  const ten = 10 ** Math.floor(Math.log10(least))
  const step = least >= S ? (ROUND.find((one) => one >= least) ?? Math.ceil(least / ROUND.at(-1)) * ROUND.at(-1)) : Math.max(1, [1, 2, 5, 10].map((n) => n * ten).find((one) => one >= least * 0.999))
  const all = []
  for (let n = Math.ceil(from / step); n * step <= to; n++) all.push({ at: n * step, says: offset(n * step, step, Math.max(Math.abs(from), Math.abs(to))) })
  return all
}
/** Where a span stands in a track of `width` pixels that shows a part of the time; null when it is outside of it. However
    short it is, it is as wide as can be seen, and never over the edge. */
export function bar(span, from, to, width, least = 2) {
  if (span.at > to || endOf(span) < from) return null
  const x = (at) => ((Math.min(to, Math.max(from, at)) - from) / (to - from || 1)) * width
  const wide = Math.max(least, x(endOf(span)) - x(span.at))
  return { left: Math.min(x(span.at), width - least), width: Math.min(wide, width - Math.min(x(span.at), width - least)) }
}
/** The bars of many, those that touch as one. */
export function bars(spans, from, to, width) {
  const all = []
  for (const one of spans.map((span) => bar(span, from, to, width)).filter(Boolean).sort((a, b) => a.left - b.left)) {
    const last = all.at(-1)
    if (last && one.left <= last.left + last.width + 0.5) last.width = Math.max(last.width, one.left + one.width - last.left)
    else all.push({ ...one })
  }
  return all
}
