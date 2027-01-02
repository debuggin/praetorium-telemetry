// How numbers, times and names are written.
const whole = new Intl.NumberFormat('en-GB')
export const count = (n) => whole.format(Math.round(n))
/** `1 error`, `2 errors`. */
export const many = (n, one, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`

/** One question got no answer, while the store answers others. */
export const noAnswer = (name, message) => `No answer for ${name}. ${message}`

/** Three digits that say something, whatever the size. */
export function short(n) {
  if (n === 0) return '0'
  const size = Math.abs(n)
  if (size >= 100) return whole.format(Math.round(n))
  if (size < 0.001) return n.toExponential(1)
  return String(Number(n.toPrecision(3)))
}
function scaled(n, by, names) {
  let at = 0
  while (Math.abs(n) >= by * 0.9995 && at < names.length - 1) (n /= by), at++
  return `${short(n)}${names[at]}`
}
export const large = (n) => (Math.abs(n) < 10_000 ? short(n) : scaled(n, 1000, ['', ' k', ' M', ' bn', ' tn']))
const bytes = (n) => scaled(n, 1024, [' B', ' KB', ' MB', ' GB', ' TB', ' PB'])

/** How long something took, from nanoseconds. */
export function took(ns) {
  const ms = Number(ns) / 1e6
  if (ms < 0.001) return `${Math.round(ms * 1e6)} ns`
  if (ms < 1) return `${short(ms * 1000)} µs`
  if (ms < 1000) return `${short(ms)} ms`
  if (ms < 60_000) return `${short(ms / 1000)} s`
  return lasts(ms)
}
/** A longer time in its two largest parts, from milliseconds. */
export function lasts(ms) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return s % 60 && s < 600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.round(s / 60)} min`
  const min = Math.round(s / 60)
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`
  const h = Math.round(min / 60)
  return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h / 24} d`
}
export const ago = (ms) => (ms < 5000 ? 'now' : `${lasts(ms)} ago`)

const two = (n) => String(n).padStart(2, '0')
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
export const dayOf = (at) => day.format(at)
export function clock(at, seconds = true) {
  const d = new Date(at)
  return `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`
}
/** The time of day, with the day when it is another one than `now`. */
export const when = (at, now, seconds = true) => (new Date(at).toDateString() === new Date(now).toDateString() ? clock(at, seconds) : `${dayOf(at)}, ${clock(at, seconds)}`)

/** A value in the unit that OpenTelemetry gives a metric (UCUM: `By`, `s`, `1`, `{item}`). */
export function measured(n, unit = '', name = '') {
  if (n === null || n === undefined || Number.isNaN(n)) return '–'
  const [what, per] = unit.split('/')
  const by = per ? `/${per}` : ''
  if (what === 'By') return bytes(n) + by
  if (what === 'bit') return scaled(n, 1000, [' bit', ' kbit', ' Mbit', ' Gbit', ' Tbit']) + by
  if (!by && what in TIMES) return n < 0 ? `-${took(-n * TIMES[what])}` : took(n * TIMES[what])
  if (what === '%') return `${short(n)}%${by}`
  if (what === '1' || what === '') return !by && /ratio|utili[sz]ation|progress/.test(name) ? `${short(n * 100)}%` : large(n) + by
  return `${large(n)} ${what.replace(/[{}]/g, '')}${by}`
}
const TIMES = { ns: 1, us: 1e3, ms: 1e6, s: 1e9, min: 6e10, h: 3.6e12, d: 8.64e13 }
