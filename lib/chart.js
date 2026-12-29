// The curve of a metric. What is live glows at its end and cools towards the past; several lines are tones of one colour.
import { fill, h, s, say } from './dom.js'
import { clock, dayOf, when } from './words.js'

const TONES = { 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 3, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 1.7, 2.4, 3, 4, 4.9, 6] }
/** Praetorium has six tones. Seven are spaced anew between the first and the last, each as far from the next as the six are:
    1.7 lies between the first and the second, nearer to the second. */
const tone = (n) => (n % 1 ? `color-mix(in oklab, var(--tone-${Math.floor(n)}), var(--tone-${Math.ceil(n)}) ${Math.round((n % 1) * 100)}%)` : `var(--tone-${n})`)
const MOST = 7
/** How many of so many lines are drawn: all that have a row each. Of more the last row says how many they are, and never of
    one alone, which would fit there itself. */
export const drawnOf = (lines) => (lines > MOST ? MOST - 1 : lines)
let ids = 0

/** A round number at or above the largest value, so that the scale stays while the values move a little. */
export function roof(most, by = 10) {
  if (!(most > 0)) return 1
  const size = by ** Math.floor(Math.log(most) / Math.log(by))
  return (by === 1024 ? [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] : [1, 1.5, 2, 3, 4, 5, 6, 8, 10]).map((n) => n * size).find((one) => one >= most * 0.9999)
}
/** Times to name under a chart, at full minutes, hours or days. */
export function hours(from, to, room) {
  const MIN = 60_000
  const gaps = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10_080].map((n) => n * MIN)
  const gap = gaps.find((gap) => (to - from) / gap <= Math.max(1, room)) ?? gaps.at(-1)
  const shift = new Date(from).getTimezoneOffset() * MIN
  const all = []
  for (let at = Math.ceil((from - shift) / gap) * gap + shift; at <= to; at += gap) all.push({ at, says: gap >= 1440 * MIN || clock(at, false) === '00:00' ? dayOf(at) : clock(at, false) })
  return all
}
// Leave out the same ticks at the edges on every card, even where the grid
// gives up some of its width to range labels and bars.
export const timeX = (at, { from, to }, width, left = 2, right = 10) => left + (at - from) / (to - from) * (width - left - right)
export function timeLabels(svg, { from, to }, x, width, height) {
  for (const { at, says } of hours(from, to, width / 90)) {
    const place = timeX(at, { from, to }, width)
    if (place > 16 && place < width - 26) svg.append(s('text', { x: x(at), y: height - 4, 'text-anchor': 'middle' }, says))
  }
}

/** How far apart the values of a metric usually are, from all of its lines: the pauses between runs are not counted by it. */
export function usualGap(lines) {
  const gaps = lines.flatMap(({ points }) => points.slice(1).map(([at], n) => at - points[n][0])).sort((a, b) => a - b)
  return gaps[gaps.length >> 2] ?? 0
}
/** Parts of a line that hang together: where it is silent for much longer than usual there is a gap. */
export function parts(points, step, usual = usualGap([{ points }])) {
  const most = Math.max(3 * usual, 2.5 * step * 1000)
  const all = []
  points.forEach((point, n) => (n && point[0] - points[n - 1][0] <= most ? all.at(-1).push(point) : all.push([point])))
  return all
}

/** How many letters the longest value on a scale has, so that room is kept for it. */
export function widest(says, top) {
  let most = 0
  for (let value = top; value > 1e-5 * Math.min(1, top); value /= 1.9) most = Math.max(most, says(value).length)
  return most
}
/** After so long without a value the last one is not what is now. */
export const OLD = 180_000
/** How many rows the names of so many lines take. */
export const rowsOf = (lines) => Math.min(lines, MOST)

/**
 * Draws lines into a box, and below them a row for each with its name and value. `points(at)` is told which values stand
 * under the pointer, or null when it has gone; `pick(from, to)` is called when a time is chosen by dragging over it. Where
 * `number` is true the value of one line alone stands elsewhere. `about(line)` says more of a line; then all are listed.
 */
export function chart(box, { pick, points: told, number = false, about } = {}) {
  const id = `tel-chart-${++ids}`
  const hidden = new Set()
  const legend = h('div.tel-legend.small')
  const place = h('div.tel-chart')
  box.append(place, legend)
  let is = null
  let over = null
  let drag = null
  /** The line whose name one points at. */
  let bright = null
  let room = {}
  let width = 0
  let height = 0
  const see = new ResizeObserver(([{ contentRect }]) => {
    if (Math.abs(contentRect.width - width) < 1 && Math.abs(contentRect.height - height) < 1) return
    ;[width, height] = [contentRect.width, contentRect.height]
    draw()
  })
  see.observe(place)
  const [L, R, T, B] = [2, 10, 18, 20]
  const x = (at) => timeX(at, is, width, L, R)
  const timeAt = (event) => {
    const area = place.getBoundingClientRect()
    return Math.min(is.to, Math.max(is.from, is.from + (((event.clientX - area.left) * (width / area.width) - L) / (width - L - R)) * (is.to - is.from)))
  }

  function draw() {
    if (!is || width < 40 || height < 30) return
    const lines = is.lines.slice(0, drawnOf(is.lines.length))
    const tones = TONES[Math.max(1, lines.length)]
    const colour = (n) => (lines.length === 1 ? (is.live ? 'var(--ember)' : 'var(--ink-2)') : tone(tones[n]))
    const shown = lines.map((line, n) => ({ ...line, n })).filter((line) => !hidden.has(line.name))
    const values = shown.flatMap((line) => line.points.map((point) => point[1]))
    const top = roof(Math.max(0, ...values), is.by)
    const low = Math.min(0, ...values)
    const bottom = low < 0 ? -roof(-low, is.by) : 0
    const y = (value) => T + (1 - (value - bottom) / (top - bottom)) * (height - T - B)
    const svg = s('svg', { width, height, role: 'img', 'aria-label': is.label })
    if (is.live) svg.append(s('defs', {}, ...shown.map(({ n }) => s('linearGradient', { id: `${id}-${n}`, gradientUnits: 'userSpaceOnUse', x1: L, x2: width - R, y1: 0, y2: 0 },
      s('stop', { offset: 0, 'stop-color': 'var(--ash)' }), s('stop', { offset: 0.85, 'stop-color': colour(n) })))))
    const ticks = height > 110 ? [bottom, (top + bottom) / 2, top] : [bottom, top]
    const letters = []
    for (const tick of ticks) {
      svg.append(s('path', { d: `M${L} ${y(tick)}H${width - R}`, stroke: 'var(--line)' }))
      if (tick !== bottom || bottom < 0) letters.push(Object.assign(s('text', { x: L, y: y(tick) - 3, class: 'tel-tick' }), { textContent: is.says(tick) }))
    }
    // Under the pointer its own time stands there instead.
    if (over !== null && !drag) svg.append(Object.assign(s('text', { x: Math.min(width - 60, Math.max(60, x(over))), y: height - 4, 'text-anchor': 'middle' }), { textContent: when(over, is.to) }))
    else timeLabels(svg, is, x, width, height)
    const usual = usualGap(is.lines)
    const out = shown.some((line) => line.name === bright)
    for (const { name, points, n } of shown) {
      const dim = out && bright !== name ? 0.18 : null
      const stroke = is.live ? `url(#${id}-${n})` : colour(n)
      for (const part of parts(points, is.step, usual)) {
        // A level line has no height, and a gradient over it would be none: so it starts half a pixel aside.
        const d = part.map(([at, value], k) => `${k ? 'L' : 'M'}${x(at).toFixed(1)} ${y(value).toFixed(1)}`).join('')
        svg.append(part.length > 1
          ? s('path', { d, fill: 'none', stroke, opacity: dim, 'stroke-width': bright === name ? 2.4 : 1.6, 'stroke-linejoin': 'round' })
          : s('circle', { cx: x(part[0][0]), cy: y(part[0][1]), r: 1.6, fill: stroke, opacity: dim }))
      }
      const end = points.at(-1)
      if (is.live && dim === null && end && is.to - end[0] < Math.max(60_000, 4 * is.step * 1000)) svg.append(
        s('circle', { cx: x(end[0]), cy: y(end[1]), r: 7, fill: colour(n), opacity: 0.24 }), s('circle', { cx: x(end[0]), cy: y(end[1]), r: 3.5, fill: colour(n) }))
    }
    svg.append(...letters)
    if (drag) svg.append(s('rect', { x: Math.min(x(drag[0]), x(drag[1])), y: T, width: Math.abs(x(drag[1]) - x(drag[0])), height: height - T - B, fill: 'var(--steel)', opacity: 0.22 }))
    else if (over !== null) {
      svg.append(s('path', { d: `M${x(over)} ${T}V${height - B}`, stroke: 'var(--line-strong)' }))
      for (const { n, value } of under(shown)) if (value !== null) svg.append(s('circle', { cx: x(over), cy: y(value), r: 3, fill: colour(n) }))
    }
    place.replaceChildren(svg)
    list(lines, shown, colour, top)
  }
  /** The rows below: they stay the same elements while their values change, so that one can point at them and press them. */
  function list(lines, shown, colour, top) {
    legend.hidden = number && is.lines.length < 2
    if (legend.hidden) return
    if (room.top !== top || room.label !== is.label) room = { top, label: is.label, is: widest(is.says, top) }
    legend.style.setProperty('--value', `${room.is}ch`)
    legend.style.setProperty('--name', `${Math.max(...is.lines.map((line) => line.name.length))}ch`)
    const more = is.lines.length - lines.length
    const all = (about ? is.lines : lines).map((line, n) => ({ ...line, n }))
    if (more && !about) all.push({ more: `and ${more} more` })
    fill(legend, all, (line) => line.more ? ' ' : line.name, (line) => {
      if (line.more) return h('span.quiet.tel-key')
      const inside = [h('i'), h('span.cut', line.name), h('b'), about ? h('span.quiet.small') : null]
      if (line.n >= lines.length) return h('div.tel-key', inside)
      const point = (on) => () => ((bright = on ? line.name : null), draw())
      return h('button.tel-key', {
        type: 'button', onclick: () => (hidden.delete(line.name) || hidden.add(line.name), draw()),
        onpointerenter: (event) => event.pointerType === 'mouse' && point(true)(), onpointerleave: point(false),
        onfocus: (event) => event.target.matches(':focus-visible') && point(true)(), onblur: point(false),
      }, inside)
    }, (line) => String(line.n >= lines.length))
    const beside = new Map(under([...shown, ...all.filter((line) => line.n >= lines.length)]).map((one) => [one.name, one]))
    for (const line of all) {
      const { element } = legend.is.get(line.more ? ' ' : line.name)
      if (line.more) {
        say(element, line.more)
        continue
      }
      const [dot, , value, note] = element.children
      const one = beside.get(line.name)
      const old = over === null && is.live && one?.at && is.to - one.at > OLD
      say(value, one ? is.says(one.value) : '')
      value.classList.toggle('quiet', !!old)
      if (note) say(note, about(line))
      if (line.n >= lines.length) continue
      dot.style.background = colour(line.n)
      element.setAttribute('aria-pressed', String(!hidden.has(line.name)))
      element.dataset.tip = `${old ? `Last at ${when(one.at, is.to, false)}. ` : ''}${hidden.has(line.name) ? 'Show it' : 'Hide it'}`
    }
  }
  /** The value of each line under the pointer; without one the last, if it is of now. */
  function under(lines) {
    return lines.map(({ name, n, points }) => {
      let best = null
      if (over === null) best = points.at(-1) ?? null
      else for (const point of points) if (!best || Math.abs(point[0] - over) < Math.abs(best[0] - over)) best = point
      return { name, n, at: best?.[0], value: best && (over === null || Math.abs(best[0] - over) <= Math.max(2.5 * is.step * 1000, (is.to - is.from) / 60)) ? best[1] : null }
    })
  }
  const tell = () => told?.(over === null || !is ? null : { at: over, says: when(over, is.to), lines: under(is.lines.slice(0, drawnOf(is.lines.length)).map((line, n) => ({ ...line, n }))) })
  place.addEventListener('pointermove', (event) => {
    if (!is || (event.pointerType === 'touch' && !drag)) return
    const at = timeAt(event)
    if (drag) drag[1] = at
    // The step whose time is nearest, so that the line stands where a value is.
    const all = is.lines.flatMap((line) => line.points.map((point) => point[0]))
    over = all.reduce((best, one) => (best === null || Math.abs(one - at) < Math.abs(best - at) ? one : best), null)
    tell(), draw()
  })
  const end = () => ((over = drag = null), tell(), draw())
  place.addEventListener('pointerleave', () => drag || end())
  if (pick) {
    place.classList.add('tel-pick')
    place.addEventListener('pointerdown', (event) => {
      if (!is || event.button || event.pointerType === 'touch') return
      event.preventDefault()
      place.setPointerCapture(event.pointerId)
      drag = [timeAt(event), timeAt(event)]
    })
    place.addEventListener('pointerup', () => {
      const [a, b] = (drag ?? [0, 0]).toSorted((a, b) => a - b)
      const far = drag && x(b) - x(a) > 6
      end()
      if (far) pick(Math.floor(a), Math.ceil(b))
    })
    place.addEventListener('pointercancel', end)
  }
  return {
    draw(next) {
      is = next
      draw()
    },
    end: () => see.disconnect(),
  }
}

/** How much came in each step, as small bars; the part that failed is red and stands below. */
export function bars(all, { from, to, step, live }) {
  const n = Math.max(1, Math.ceil((to - from) / (step * 1000)))
  const at = new Map(all.map((one) => [one.at, one]))
  const most = Math.max(1, ...all.map((one) => one.n))
  const svg = s('svg', { class: 'tel-bars', viewBox: `0 0 ${n * 4} 24`, preserveAspectRatio: 'none', 'aria-hidden': 'true' })
  const first = Math.floor(to / (step * 1000)) * step * 1000 - (n - 1) * step * 1000
  // Few beside many are still seen: the height goes by the root.
  const high = (n) => (n ? Math.max(1.5, 24 * Math.sqrt(n / most)) : 0)
  for (let k = 0; k < n; k++) {
    const one = at.get(first + k * step * 1000)
    if (!one) continue
    const age = 1 - k / n
    const [all, bad] = [high(one.n), Math.min(high(one.n), high(one.errors))]
    svg.append(s('rect', { x: k * 4, y: 24 - all, width: 3, height: all, fill: live && age < 0.05 ? 'var(--ember)' : live && age < 0.25 ? 'var(--warm)' : 'var(--ash)', opacity: live ? null : 0.8 }))
    if (bad) svg.append(s('rect', { x: k * 4, y: 24 - bad, width: 3, height: bad, fill: 'var(--red)' }))
  }
  return svg
}
